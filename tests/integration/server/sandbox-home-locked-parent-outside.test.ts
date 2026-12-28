import "reflect-metadata";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("a harness home whose parent cannot be read outside the workspace", () => {
  let root: string;
  let workspace: string;
  let locked: string;
  let booted: HarnessServer | undefined;
  const previous = {
    home: process.env.HARNESS__HOME,
    mode: process.env.HARNESS__SANDBOX__MODE,
    provider: process.env.HARNESS__LLM__PROVIDER,
    toolsRoot: process.env.HARNESS__TOOLS__WORKSPACE_ROOT,
  };

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "harness-home-locked-parent-")));
    workspace = join(root, "workspace");
    locked = join(root, "locked");
    mkdirSync(workspace);
    mkdirSync(locked);
    chmodSync(locked, 0o000);
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspace;
    process.env.HARNESS__HOME = join(locked, "home");
  });

  afterEach(async () => {
    await booted?.close();
    booted = undefined;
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

  it("stops with a clear message when the home sits under an unreadable folder outside the workspace", async () => {
    await expect(
      bootHarness({
        workspaceRoot: workspace,
        persistence: { adapter: "fs", root: join(root, "data"), alias: "home-locked-parent" },
        port: 0,
        host: "127.0.0.1",
        profile: "base",
        patchPath: false,
        pluginRoots: [],
        enabledPlugins: [],
      })
    ).rejects.toMatchObject({ reason: "HARNESS_HOME_FOLDER_MISSING" });
    expect(existsSync(join(locked, "home"))).toBe(false);
  });
});
