import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const OFFICE_PLUGIN = "@decaf-ts/harness-office";
const OFFICE_TOOLS = [
  "office_render",
  "office_convert",
  "office_recalculate",
] as const;

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-office-allowlisted-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-office-allowlisted-home-")
);
const adapterAlias = `saa-2648-office-allowlisted-${Date.now()}`;

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: office plugin allowlisted", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: adapterAlias },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      pluginDirs: [join(process.cwd(), "plugins/office")],
      enabledPlugins: [OFFICE_PLUGIN],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("registers the three office tools with no plugin error and unwinds them on disable", async () => {
    const status = (await server.loader.status()).find(
      (entry) => entry.name === OFFICE_PLUGIN
    );
    expect(status).toBeDefined();
    expect(status?.enabled).toBe(true);
    expect(status?.error).toBeUndefined();
    expect(status?.bundles).toEqual(["office"]);

    const registry = await libService<LibToolRegistry>("harness-tools");
    const before = registry.list().map((entry) => entry.name);
    for (const tool of OFFICE_TOOLS) {
      expect(before).toContain(tool);
    }

    const disabled = await server.loader.disable(OFFICE_PLUGIN);
    expect(disabled.enabled).toBe(false);
    expect(disabled.error).toBeUndefined();

    const after = (await libService<LibToolRegistry>("harness-tools"))
      .list()
      .map((entry) => entry.name);
    for (const tool of OFFICE_TOOLS) {
      expect(after).not.toContain(tool);
    }
  });
});
