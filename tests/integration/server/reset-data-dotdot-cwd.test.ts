import "reflect-metadata";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("reset-data guards the working directory through real containment", () => {
  const originalCwd = process.cwd();
  const previous = {
    home: process.env.HARNESS__HOME,
    provider: process.env.HARNESS__LLM__PROVIDER,
  };
  let root: string;
  let homeDir: string;
  let server: HarnessServer | undefined;
  let sequence = 0;

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "harness-reset-dotdot-")));
  });

  beforeEach(() => {
    homeDir = join(root, `home-${++sequence}`);
    mkdirSync(homeDir);
    writeFileSync(join(homeDir, "keep.txt"), "keep");
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__HOME = homeDir;
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    process.chdir(originalCwd);
  });

  afterAll(async () => {
    process.chdir(originalCwd);
    if (previous.home === undefined) delete process.env.HARNESS__HOME;
    else process.env.HARNESS__HOME = previous.home;
    if (previous.provider === undefined) delete process.env.HARNESS__LLM__PROVIDER;
    else process.env.HARNESS__LLM__PROVIDER = previous.provider;
    await removeDir(root);
  });

  const boot = (resetData: boolean) =>
    bootHarness({
      workspaceRoot: root,
      persistence: { adapter: "fs", root: homeDir, alias: "reset-dotdot" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
      resetData,
    });

  it("refuses a root holding a working directory named ..proj and removes nothing", async () => {
    const dotdotCwd = join(homeDir, "..proj");
    mkdirSync(dotdotCwd);
    writeFileSync(join(dotdotCwd, "work.txt"), "work");
    process.chdir(dotdotCwd);
    await expect(boot(true)).rejects.toThrow(/Refusing to reset/);
    expect(existsSync(join(homeDir, "keep.txt"))).toBe(true);
    expect(existsSync(join(dotdotCwd, "work.txt"))).toBe(true);
  });

  it("still refuses a root holding a working directory named proj", async () => {
    const projCwd = join(homeDir, "proj");
    mkdirSync(projCwd);
    process.chdir(projCwd);
    await expect(boot(true)).rejects.toThrow(/Refusing to reset/);
    expect(existsSync(join(homeDir, "keep.txt"))).toBe(true);
    expect(existsSync(projCwd)).toBe(true);
  });

  it("allows a legitimate root that does not hold the working directory", async () => {
    const outsideCwd = join(root, `cwd-${++sequence}`);
    mkdirSync(outsideCwd);
    process.chdir(outsideCwd);
    server = await boot(true);
    expect(server).toBeDefined();
    expect(existsSync(join(homeDir, "keep.txt"))).toBe(false);
  });
});
