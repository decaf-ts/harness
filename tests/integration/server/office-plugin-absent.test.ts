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

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-office-absent-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-office-absent-home-"));
const adapterAlias = `saa-2648-office-absent-${Date.now()}`;

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: office plugin absent", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: adapterAlias },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      pluginDirs: [join(process.cwd(), "plugins/office")],
      enabledPlugins: [],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("boots without an activation error and registers no office tool", async () => {
    const statuses = await server.loader.status();
    const status = statuses.find((entry) => entry.name === OFFICE_PLUGIN);

    expect(status).toBeDefined();
    expect(status?.enabled).toBe(false);
    expect(status?.error).toBeUndefined();

    const tools = await libService<LibToolRegistry>("harness-tools");
    const names = tools.list().map((entry) => entry.name);
    for (const tool of OFFICE_TOOLS) {
      expect(names).not.toContain(tool);
    }
  });
});
