import "reflect-metadata";
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "./server-support";
import { bootHarness } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

const ENV = {
  home: process.env.HARNESS__HOME,
  mode: process.env.HARNESS__SANDBOX__MODE,
  provider: process.env.HARNESS__LLM__PROVIDER,
  toolsRoot: process.env.HARNESS__TOOLS__WORKSPACE_ROOT,
  roots: process.env.HARNESS__WORKSPACES__ROOTS,
};

describe("an uncreatable harness home inside another registered workspace root stops boot", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "harness-home-extra-")));
  const workspace = join(root, "workspace");
  let server: HarnessServer | undefined;

  beforeEach(() => {
    mkdirSync(workspace, { recursive: true });
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspace;
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    for (const [key, name] of [
      ["home", "HARNESS__HOME"],
      ["mode", "HARNESS__SANDBOX__MODE"],
      ["provider", "HARNESS__LLM__PROVIDER"],
      ["toolsRoot", "HARNESS__TOOLS__WORKSPACE_ROOT"],
      ["roots", "HARNESS__WORKSPACES__ROOTS"],
    ] as const) {
      if (ENV[key] === undefined) delete process.env[name];
      else process.env[name] = ENV[key];
    }
    await removeDir(root);
  });

  const boot = () =>
    bootHarness({
      workspaceRoot: workspace,
      persistence: { adapter: "fs", root: join(root, "data"), alias: "home-extra" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });

  it("fails the boot when the home is written inside the other root", async () => {
    const extra = join(root, "extra");
    mkdirSync(extra, { recursive: true });
    writeFileSync(join(extra, "blocker"), "x");
    process.env.HARNESS__WORKSPACES__ROOTS = extra;
    process.env.HARNESS__HOME = join(extra, "blocker", "home");

    await expect(boot()).rejects.toThrow();
  });

  it("fails the boot when the home real path is inside a linked other root", async () => {
    const realExtra = join(root, "extra-real");
    const extra = join(root, "extra-link");
    mkdirSync(realExtra, { recursive: true });
    writeFileSync(join(realExtra, "blocker"), "x");
    symlinkSync(realExtra, extra);
    process.env.HARNESS__WORKSPACES__ROOTS = extra;
    process.env.HARNESS__HOME = join(realExtra, "blocker", "home");

    await expect(boot()).rejects.toThrow();
  });
});
