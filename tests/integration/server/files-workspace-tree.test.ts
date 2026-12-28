import "reflect-metadata";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "files-workspace-tree-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ws-tree-"));
const outside = mkdtempSync(join(tmpdir(), "harness-ws-tree-outside-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-ws-tree-home-"));

const at = (...parts: string[]) => join(workspaceRoot, ...parts);
mkdirSync(at("src", "one", "two"), { recursive: true });
mkdirSync(at("many"));
writeFileSync(at(".env"), "1");
writeFileSync(at("Thumbs.db"), "1");
writeFileSync(at("src", "a.ts"), "1");
for (let i = 0; i < 1001; i++) writeFileSync(at("many", `f${i}`), "");
symlinkSync(at("src"), at("inside-link"));
symlinkSync(outside, at("outside-link"));
symlinkSync(at("missing"), at("broken-link"));

const previousHarnessHome = process.env.HARNESS__HOME;
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: workspace files tree route", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "files-workspace-tree" },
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
      body: JSON.stringify({ path: workspaceRoot, title: "Tree workspace" }),
    });
    expect(created.status).toBe(201);
    workspaceId = created.body.workspace?.workspaceId ?? created.body.workspaceId;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(outside);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    if (previousHarnessHome === undefined) delete process.env.HARNESS__HOME;
    else process.env.HARNESS__HOME = previousHarnessHome;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  const tree = (path?: string, id = workspaceId, headers: Record<string, string> = bearer) =>
    request<Record<string, any>>(
      `${baseUrl}/workspaces/${id}/files/tree${path === undefined ? "" : `?path=${encodeURIComponent(path)}`}`,
      { headers }
    );

  test("C46 tree route lists links hidden and compact entries", async () => {
    const root = await tree();
    expect(root.status).toBe(200);
    expect(root.body.path).toBe(".");
    expect(root.body.truncated).toBe(false);
    const byName = Object.fromEntries(
      root.body.entries.map((entry: Record<string, any>) => [entry.name, entry])
    );
    expect(Object.keys(byName)).not.toContain("Thumbs.db");
    expect(byName[".env"]).toEqual({ name: ".env", path: ".env", type: "file", hidden: true });
    expect(byName["inside-link"]).toMatchObject({ type: "directory", link: true });
    expect(byName["broken-link"]).toMatchObject({ type: "other", link: true, broken: true });

    const src = await tree("src");
    expect(src.body.entries.map((entry: Record<string, any>) => entry.path)).toEqual([
      "src/one",
      "src/a.ts",
    ]);
    expect(src.body.entries[0].compact).toBe(true);
    // A link inside the workspace opens under its own path.
    expect((await tree("inside-link")).body.entries[0].path).toBe("inside-link/one");

    const many = await tree("many");
    expect(many.body.entries).toHaveLength(1000);
    expect(many.body.truncated).toBe(true);

    expect((await tree("../x")).status).toBe(400);
    expect((await tree("/etc")).status).toBe(400);
    expect((await tree("a\0b")).status).toBe(400);
    expect((await tree("src/a.ts")).status).toBe(400);
    expect((await tree("outside-link")).status).toBe(403);
    expect((await tree("missing")).status).toBe(404);
    expect((await tree(".", "missing-workspace")).status).toBe(404);
    expect((await tree(".", workspaceId, {})).status).toBe(401);
  });

  test("C9 a path hidden by the settings patterns is not searched", async () => {
    const saved = await request(`${baseUrl}/files/settings`, {
      method: "PUT",
      headers: { "content-type": "application/json", ...bearer },
      body: JSON.stringify({ field: "excludedPatterns", value: ["src/one"] }),
    });
    expect(saved.status).toBe(200);
    const found = await request<Record<string, any>>(
      `${baseUrl}/workspaces/${workspaceId}/files/search?q=two`,
      { headers: bearer }
    );
    expect(found.status).toBe(200);
    expect(found.body.matches).toEqual([]);
    expect((await tree("src")).body.entries.map((e: Record<string, any>) => e.name)).toEqual([
      "a.ts",
    ]);
  });
});

describe("harness server integration: files plugin by default", () => {
  const boot = async (disabledPlugins: string[]) => {
    const server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: `files-default-${disabledPlugins.length}` },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      disabledPlugins,
    });
    const plugins = await request<Array<Record<string, any>>>(`${serverUrl(server)}/plugins`);
    await server.close();
    return plugins.body.find((entry) => entry.name === "@decaf-ts/harness-files")?.enabled;
  };

  test("C47 boots enabled without a plugin list and the disabled list removes it", async () => {
    expect(await boot([])).toBe(true);
    expect(await boot(["@decaf-ts/harness-files"])).toBe(false);
  });
});
