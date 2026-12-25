/**
 * What the creator scaffolds works: in a temporary folder the package typechecks, builds, passes its own
 * tests, and the server discovers it, turns it on and serves its route, settings and tool.
 *
 * The folder is inside the repository, so that the packages of the harness resolve from above it, also with
 * `--preserve-symlinks`.
 */
import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { linkHostModules, scaffoldFiles } from "../../../plugins/creator/src/backend/console/scaffold";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, SERVER_FIXTURES_ROOT, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const root = mkdtempSync(join(process.cwd(), ".creator-scaffold-"));
const modules = join(process.cwd(), "node_modules");
const previousHome = process.env.HARNESS__HOME;
process.env.HARNESS__HOME = join(root, "home");
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = root;

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });

const PLUGINS = {
  notes: { screen: true, settings: true, tool: true },
  bare: { screen: false, settings: false, tool: false },
};
const directory = (id: string) => join(root, "plugins", id);

/** Runs a tool of the harness inside a generated package, with the output in the error when it fails. */
function runIn(cwd: string, label: string, script: string, ...args: string[]): void {
  try {
    execFileSync(process.execPath, [join(modules, script), ...args], {
      cwd,
      env: { ...process.env, NODE_OPTIONS: "" },
      stdio: "pipe",
    });
  } catch (error: any) {
    throw new Error(`${label}: ${script}\n${error.stdout}\n${error.stderr}`, { cause: error });
  }
}

function run(id: string, script: string, ...args: string[]): void {
  runIn(directory(id), id, script, ...args);
}

describe("harness server integration: a scaffolded plugin", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    for (const [id, parts] of Object.entries(PLUGINS)) {
      for (const [path, content] of Object.entries(scaffoldFiles({ name: id, parts }))) {
        mkdirSync(dirname(join(directory(id), path)), { recursive: true });
        writeFileSync(join(directory(id), path), content);
      }
    }
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(root);
    if (previousHome === undefined) delete process.env.HARNESS__HOME;
    else process.env.HARNESS__HOME = previousHome;
  });

  it.each(Object.keys(PLUGINS))("%s typechecks, builds and passes its own tests", (id) => {
    run(id, "typescript/bin/tsc", "-p", "tsconfig.json");
    run(id, "vitest/vitest.mjs", "run", "--config", "vitest.config.ts");
  });

  it("tests a scaffolded plugin outside the repository through the host modules link", async () => {
    const outside = mkdtempSync(join(tmpdir(), "creator-scaffold-outside-"));
    try {
      for (const [path, content] of Object.entries(scaffoldFiles({ name: "outside-test", parts: PLUGINS.notes }))) {
        mkdirSync(dirname(join(outside, path)), { recursive: true });
        writeFileSync(join(outside, path), content);
      }
      await linkHostModules(outside);
      runIn(outside, "outside-test", "vitest/vitest.mjs", "run", "--config", "vitest.config.ts");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  /** One Node process of the fixture on a data folder outside the repository. */
  function outside(home: string, scenario: string): Record<string, any> {
    const output = execFileSync(
      process.execPath,
      [join(SERVER_FIXTURES_ROOT, "creator-outside-install.mjs"), home, scenario],
      { env: { ...process.env, NODE_OPTIONS: "" }, encoding: "utf8", stdio: "pipe" }
    );
    return JSON.parse(output.split("\nRESULT ")[1]);
  }

  it("is installed by the creator under a data folder outside the repository and works there", () => {
    const home = mkdtempSync(join(tmpdir(), "creator-scaffold-home-"));
    try {
      const result = outside(home, "console");
      expect(result).toMatchObject({ applied: "applied", enabled: true, ping: "hi", after: 404 });
      expect(result.listed).toContain("harness-outside.settings");
      const kept = ["applied", "hi", "rolled_back", "hi"];
      expect(result.updated).toEqual(kept);
      expect(result.removed).toEqual(["applied", 404, "rolled_back", "hi"]);
      expect(result.summary).toContain("there is no screen and no settings page");
      expect(result.taken).toBe(
        '[CreatorPipelineError][400] The service key "harness-workspace-settings" is already in use by the harness; choose another package name'
      );
      // A proposal that names itself `creator` gets no link.
      expect(result.proposal).toEqual(["applied", false]);
      expect(result.restored).toEqual([false, true, "hi"]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("loads again after a restart when the loader's update failed", () => {
    const home = mkdtempSync(join(tmpdir(), "creator-scaffold-home-"));
    try {
      const broken = outside(home, "break");
      expect(broken.error).toContain("restored previous version");
      expect(broken).toMatchObject({ ping: "hi", linked: true });
      expect(outside(home, "restarted")).toEqual({ ping: "hi", linked: true });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("is discovered, turned on, serves its parts and keeps them off when turned off", async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "creator-scaffold" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginDirs: Object.keys(PLUGINS).map(directory),
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    const listed = async () =>
      (await request<Array<{ name: string; enabled: boolean }>>(`${baseUrl}/plugins`)).body;
    expect((await listed()).map((plugin) => plugin.name)).toEqual(
      expect.arrayContaining(["notes", "bare"])
    );
    const catalogue = async () =>
      (await request<{ settings?: Array<{ id: string }> }>(`${baseUrl}/plugins/ui-contributions`)).body.settings ?? [];
    expect((await catalogue()).map((item) => item.id)).toContain("notes.settings");
    expect((await request(`${baseUrl}/notes/ping`)).status).toBe(404);

    for (const id of Object.keys(PLUGINS)) {
      const enabled = await postJson<Record<string, any>>(`${baseUrl}/plugins/${id}/enable`, {});
      expect(enabled.body.error).toBeUndefined();
      expect((await request(`${baseUrl}/${id}/ping`)).text).toBe("DUMMY PLUGIN OK");
    }
    const detail = await request<Record<string, any>>(`${baseUrl}/plugins/notes/detail`);
    expect(JSON.stringify(detail.body)).toContain("notes_ping");

    const saved = await request(`${baseUrl}/notes/settings`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reply: "hi" }),
    } as never);
    expect(saved.status).toBe(200);
    expect((await request(`${baseUrl}/notes/ping`)).text).toBe("hi");

    expect((await postJson(`${baseUrl}/plugins/notes/disable`, {})).status).toBe(201);
    expect((await request(`${baseUrl}/notes/ping`)).status).toBe(404);
    const off = await request<{ reply: string }>(`${baseUrl}/notes/settings`);
    expect(off.body.reply).toBe("hi");
    const savedOff = await request(`${baseUrl}/notes/settings`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reply: "saved while off" }),
    } as never);
    expect(savedOff.status).toBe(200);
    expect((await postJson(`${baseUrl}/plugins/notes/enable`, {})).status).toBe(201);
    expect((await request(`${baseUrl}/notes/ping`)).text).toBe("saved while off");
  });
});
