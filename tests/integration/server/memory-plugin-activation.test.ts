import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import {
  bootHarnessFromLib,
  libService,
  MEMORY_PLUGIN,
  type LibToolRegistry,
} from "./memory-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-memory-activation-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("memory plugin real loader activation", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2053-memory-activation" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [MEMORY_PLUGIN],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  it("activates the bundle and registers its View/Snapshot services without a pre-import", async () => {
    const status = (await server.loader.status()).find(
      (entry) => entry.name === MEMORY_PLUGIN
    );

    expect(status?.enabled).toBe(true);
    expect(status?.error).toBeUndefined();
    expect(status?.bundles).toEqual(["memory"]);

    const views = await libService("harness-memory-views");
    expect(views).toBeDefined();
    const snapshots = await libService("harness-memory-snapshots");
    expect(snapshots).toBeDefined();

    const registry = await libService<LibToolRegistry>("harness-tools");
    expect(registry.get("mnemon_view_route")).toBeDefined();
    expect(registry.get("mnemon_view_action")).toBeDefined();
  });
});
