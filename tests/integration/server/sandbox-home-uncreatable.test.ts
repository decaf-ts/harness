import "reflect-metadata";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("an uncreatable harness home stops boot with a clear message", () => {
  let root: string;
  let workspace: string;
  let server: HarnessServer | undefined;
  let readOnly: string | undefined;
  let sequence = 0;
  const previous = {
    home: process.env.HARNESS__HOME,
    mode: process.env.HARNESS__SANDBOX__MODE,
    provider: process.env.HARNESS__LLM__PROVIDER,
    toolsRoot: process.env.HARNESS__TOOLS__WORKSPACE_ROOT,
  };

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "harness-home-uncreatable-")));
    workspace = join(root, "workspace");
    mkdirSync(workspace);
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspace;
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    if (readOnly) chmodSync(readOnly, 0o755);
    readOnly = undefined;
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

  const boot = async (home: string): Promise<HarnessServer> => {
    process.env.HARNESS__HOME = home;
    sequence += 1;
    return bootHarness({
      workspaceRoot: workspace,
      persistence: { adapter: "fs", root: join(root, "data"), alias: `home-uncreatable-${sequence}` },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
  };

  it("stops when the home parent is read-only outside the workspace", async () => {
    readOnly = join(root, "readonly");
    mkdirSync(readOnly);
    chmodSync(readOnly, 0o555);
    const home = join(readOnly, "home");
    await expect(boot(home)).rejects.toMatchObject({
      reason: "HARNESS_HOME_FOLDER_MISSING",
    });
    expect(existsSync(home)).toBe(false);
  });

  it("stops when the home is a dangling link outside the workspace", async () => {
    const home = join(root, "home");
    symlinkSync(join(root, "missing-target"), home);
    await expect(boot(home)).rejects.toMatchObject({
      reason: "HARNESS_HOME_FOLDER_MISSING",
    });
    expect(lstatSync(home).isSymbolicLink()).toBe(true);
  });
});
