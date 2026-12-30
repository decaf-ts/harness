/**
 * @module harness/tests/integration/plugins/workflow/workflow-settings-off.test
 * @summary The settings route answers while the plugin is off, and what was saved then holds when it is on again, with
 * its tools. Needs the built `lib/esm` and plugin packages.
 */
import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allPluginDirs, putJson, request } from "../../server/server-support";
import { bootHarnessFromLib, libService } from "../../server/terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const PLUGIN = "@decaf-ts/harness-workflow";
const home = mkdtempSync(join(tmpdir(), "harness-workflow-off-"));
const previous = { home: process.env.HARNESS__HOME, user: process.env.HOME };
process.env.HARNESS__HOME = home;
process.env.HOME = home;

describe("workflow settings across off and on", () => {
  let server: any;
  let url = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: `workflow-off-${Date.now()}` },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      pluginDirs: allPluginDirs(),
      enabledPlugins: [PLUGIN],
    });
    url = `http://127.0.0.1:${server.app.getHttpServer().address().port}/workflow/settings`;
  });

  afterAll(async () => {
    await server?.close();
    process.env.HARNESS__HOME = previous.home;
    process.env.HOME = previous.user;
    rmSync(home, { recursive: true, force: true });
  });

  it("saves while off and keeps it for on, with the tools back", async () => {
    const tools = await libService<{ has(name: string): boolean }>("harness-tools");
    expect(tools.has("pstack_subagent")).toBe(true);

    await server.loader.disable(PLUGIN);
    expect(tools.has("pstack_subagent")).toBe(false);
    expect((await putJson(url, { budget: "7", restrictSubagentModels: true })).status).toBe(200);

    await server.loader.enable(PLUGIN);
    expect(tools.has("pstack_subagent")).toBe(true);
    expect((await request(url)).body).toMatchObject({ budget: "7", restrictSubagentModels: true });
  });
});
