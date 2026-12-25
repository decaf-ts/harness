import "reflect-metadata";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarness } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("a home link to a locked folder inside the workspace stops boot", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "harness-home-locked-link-")));
  const workspace = join(root, "workspace");
  const locked = join(workspace, "locked");
  const home = join(root, "home");
  const previous = {
    home: process.env.HARNESS__HOME,
    mode: process.env.HARNESS__SANDBOX__MODE,
    provider: process.env.HARNESS__LLM__PROVIDER,
    toolsRoot: process.env.HARNESS__TOOLS__WORKSPACE_ROOT,
  };

  beforeAll(() => {
    mkdirSync(locked, { recursive: true });
    symlinkSync(join(locked, "home"), home);
    chmodSync(locked, 0o000);
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspace;
    process.env.HARNESS__HOME = home;
  });

  afterAll(async () => {
    chmodSync(locked, 0o755);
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

  it("stops the boot when the home link leads into a locked workspace folder", async () => {
    await expect(
      bootHarness({
        workspaceRoot: workspace,
        persistence: { adapter: "fs", root: join(root, "data"), alias: "home-locked-link" },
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
