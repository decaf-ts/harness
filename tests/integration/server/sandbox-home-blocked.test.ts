import "reflect-metadata";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarness } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("an uncreatable harness home inside the workspace stops boot", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "harness-home-blocked-")));
  const workspace = join(root, "workspace");
  const previous = {
    home: process.env.HARNESS__HOME,
    mode: process.env.HARNESS__SANDBOX__MODE,
    provider: process.env.HARNESS__LLM__PROVIDER,
    toolsRoot: process.env.HARNESS__TOOLS__WORKSPACE_ROOT,
  };

  beforeAll(() => {
    mkdirSync(workspace);
    writeFileSync(join(workspace, "blocker"), "x");
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspace;
    process.env.HARNESS__HOME = join(workspace, "blocker", "home");
  });

  afterAll(async () => {
    if (previous.home === undefined) delete process.env.HARNESS__HOME;
    else process.env.HARNESS__HOME = previous.home;
    if (previous.mode === undefined) delete process.env.HARNESS__SANDBOX__MODE;
    else process.env.HARNESS__SANDBOX__MODE = previous.mode;
    if (previous.provider === undefined) delete process.env.HARNESS__LLM__PROVIDER;
    else process.env.HARNESS__LLM__PROVIDER = previous.provider;
    if (previous.toolsRoot === undefined) delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    else process.env.HARNESS__TOOLS__WORKSPACE_ROOT = previous.toolsRoot;
    await removeDir(root);
  });

  it("fails the boot when the home cannot be created under the workspace", async () => {
    await expect(
      bootHarness({
        workspaceRoot: workspace,
        persistence: { adapter: "fs", root: join(root, "data"), alias: "home-blocked" },
        port: 0,
        host: "127.0.0.1",
        profile: "base",
        patchPath: false,
        pluginRoots: [],
        enabledPlugins: [],
      })
    ).rejects.toThrow();
  });
});
