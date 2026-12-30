import "reflect-metadata";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";
import { FILES_PLUGIN } from "./files-server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "files-workspace-search-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ws-search-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-ws-search-home-"));

mkdirSync(join(workspaceRoot, "dist"), { recursive: true });
mkdirSync(join(workspaceRoot, "src"), { recursive: true });
writeFileSync(join(workspaceRoot, "dist", "app.js"), "1", "utf8");
writeFileSync(join(workspaceRoot, "src", "app.ts"), "1", "utf8");
writeFileSync(join(workspaceRoot, "src", "keep.ts"), "1", "utf8");

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: workspace files search route", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const jsonBearer = { "content-type": "application/json", ...bearer };

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "files-workspace-search" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [FILES_PLUGIN],
    });
    baseUrl = serverUrl(server);
    const created = await request<Record<string, any>>(
      `${baseUrl}/workspaces`,
      {
        method: "POST",
        headers: jsonBearer,
        body: JSON.stringify({ path: workspaceRoot, title: "Search workspace" }),
      }
    );
    expect(created.status).toBe(201);
    workspaceId = created.body.workspace?.workspaceId ?? created.body.workspaceId;
    expect(typeof workspaceId).toBe("string");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  test("C12 search route validates input and answers 200 400 401 404", async () => {
    const searchUrl = (id: string, query: string): string =>
      `${baseUrl}/workspaces/${encodeURIComponent(id)}/files/search${query}`;

    const missingQ = await request(searchUrl(workspaceId, ""), {
      headers: bearer,
    });
    expect(missingQ.status).toBe(400);

    const invalidQueries = [
      "?q=",
      `?q=${"a".repeat(257)}`,
      "?q=a%00b",
      `?q=app&${Array.from({ length: 65 }, () => "exclude=dist").join("&")}`,
      "?q=app&exclude=..%2Fx",
      "?q=app&exclude=*.log",
      "?q=app&exclude=%2Fetc",
    ];
    for (const query of invalidQueries) {
      const rejected = await request(searchUrl(workspaceId, query), {
        headers: bearer,
      });
      expect(rejected.status).toBe(400);
    }

    const unauthorized = await request(searchUrl(workspaceId, "?q=app"));
    expect(unauthorized.status).toBe(401);

    const unknown = await request(searchUrl("missing-workspace", "?q=app"), {
      headers: bearer,
    });
    expect(unknown.status).toBe(404);

    const accepted = await request<Record<string, any>>(
      searchUrl(workspaceId, "?q=%20app%20&exclude=.%2Fdist%2F"),
      { headers: bearer }
    );
    expect(accepted.status).toBe(200);
    expect(accepted.body).toEqual({
      query: "app",
      matches: [{ path: "src/app.ts", type: "file" }],
      count: 1,
      truncated: false,
      incomplete: false,
    });
  });
});
