import "reflect-metadata";
import { mkdtempSync, readFileSync, symlinkSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "files-workspace-upload-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ws-up-"));
const outside = mkdtempSync(join(tmpdir(), "harness-ws-up-outside-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-ws-up-home-"));
symlinkSync(outside, join(workspaceRoot, "out"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: workspace files upload route", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "files-workspace-upload" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-files"],
    });
    baseUrl = serverUrl(server);
    const created = await request<Record<string, any>>(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: { "content-type": "application/json", ...bearer },
      body: JSON.stringify({ path: workspaceRoot, title: "Upload workspace" }),
    });
    workspaceId = created.body.workspace?.workspaceId ?? created.body.workspaceId;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(outside);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  const url = (query: string, id = workspaceId) => `${baseUrl}/workspaces/${id}/files/upload?${query}`;
  const upload = (query: string, headers: Record<string, string> = bearer, id = workspaceId) =>
    request<Record<string, any>>(url(query, id), {
      method: "POST",
      headers: { "content-type": "application/octet-stream", ...headers },
      body: "data",
    });

  test("C57 upload route answers its statuses", async () => {
    const created = await upload("path=a%2Fb.bin");
    expect([created.status, created.body]).toEqual([201, { path: "a/b.bin", size: 4 }]);
    expect(readFileSync(join(workspaceRoot, "a/b.bin"), "utf8")).toBe("data");
    for (const query of ["path=..%2Fx", "path=%2Fx", "path=a%2F%2Fx", "path=", "path=x&replace=yes"]) {
      expect([query, (await upload(query)).status]).toEqual([query, 400]);
    }
    expect((await upload("path=c", {})).status).toBe(401);
    expect((await upload("path=out%2Fc")).status).toBe(403);
    expect((await upload("path=c", bearer, "missing-workspace")).status).toBe(404);
    expect((await upload("path=a%2Fb.bin&replace=false")).status).toBe(409);
    expect((await upload("path=a%2Fb.bin")).status).toBe(201);

    // Answered from Content-Length, with no byte of the body sent.
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const sent = httpRequest(url("path=huge"), {
        method: "POST",
        headers: {
          "content-type": "application/octet-stream",
          "content-length": "134217729",
          ...bearer,
        },
      });
      sent.on("response", (response) => {
        resolve(response.statusCode);
        sent.destroy();
      });
      sent.on("error", reject);
      sent.flushHeaders();
    });
    expect(status).toBe(413);
  });
});
