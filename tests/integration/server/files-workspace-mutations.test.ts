import "reflect-metadata";
import { existsSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "files-workspace-mutations-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ws-mut-"));
const outside = mkdtempSync(join(tmpdir(), "harness-ws-mut-outside-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-ws-mut-home-"));
writeFileSync(join(workspaceRoot, "taken"), "1");
symlinkSync(outside, join(workspaceRoot, "out"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: workspace files mutation routes", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "files-workspace-mutations" },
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
      body: JSON.stringify({ path: workspaceRoot, title: "Mutations workspace" }),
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

  const post = (route: string, body: unknown, headers: Record<string, string> = bearer, id = workspaceId) =>
    request<Record<string, any>>(`${baseUrl}/workspaces/${id}/files/${route}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  test("C55 mutation routes answer their statuses", async () => {
    const created = await post("create", { path: "a", kind: "file" });
    expect([created.status, created.body]).toEqual([201, { path: "a", kind: "file" }]);
    const renamed = await post("rename", { path: "a", name: "b" });
    expect([renamed.status, renamed.body]).toEqual([201, { path: "b" }]);
    const deleted = await post("delete", { path: "b" });
    expect([deleted.status, deleted.body]).toEqual([201, { path: "b" }]);
    expect(existsSync(join(workspaceRoot, "b"))).toBe(false);

    const bodies: Record<string, Record<string, string>> = {
      create: { path: "n", kind: "file" },
      rename: { path: "taken", name: "n" },
      delete: { path: "taken" },
    };
    for (const [route, body] of Object.entries(bodies)) {
      expect((await post(route, { ...body, extra: "1" })).status).toBe(400);
      expect((await post(route, { ...body, path: "../x" })).status).toBe(400);
      expect((await post(route, body, {})).status).toBe(401);
      expect((await post(route, { ...body, path: "out/x" })).status).toBe(403);
      expect((await post(route, body, bearer, "missing-workspace")).status).toBe(404);
      expect((await post(route, { ...body, path: "no/x" })).status).toBe(404);
    }
    expect((await post("create", { path: "taken", kind: "file" })).status).toBe(409);
    await post("create", { path: "other", kind: "directory" });
    expect((await post("rename", { path: "other", name: "taken" })).status).toBe(409);
    expect(existsSync(join(workspaceRoot, "taken"))).toBe(true);
  });
});
