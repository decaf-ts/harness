import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from "vitest";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

const previousLlmProvider = process.env.HARNESS__LLM__PROVIDER;
const previousGuard = process.env.HARNESS__GUARD;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

describe("F4 - --reset-data execution before boot", () => {
  const cleanup: string[] = [];
  const openServers: Array<{ close(): Promise<void> }> = [];
  let previousHome: string | undefined;
  let previousResetEnv: string | undefined;

  beforeEach(() => {
    previousHome = process.env.HARNESS__HOME;
    previousResetEnv = process.env.HARNESS__RESET_DATA;
  });

  afterEach(async () => {
    while (openServers.length) {
      const server = openServers.pop() as { close(): Promise<void> };
      try {
        await server.close();
      } catch {
        // best effort close of a partially booted server
      }
    }
    while (cleanup.length) {
      await rm(cleanup.pop() as string, { recursive: true, force: true });
    }
    if (previousHome === undefined) delete process.env.HARNESS__HOME;
    else process.env.HARNESS__HOME = previousHome;
    if (previousResetEnv === undefined) delete process.env.HARNESS__RESET_DATA;
    else process.env.HARNESS__RESET_DATA = previousResetEnv;
  });

  afterAll(() => {
    if (previousLlmProvider === undefined)
      delete process.env.HARNESS__LLM__PROVIDER;
    else process.env.HARNESS__LLM__PROVIDER = previousLlmProvider;
    if (previousGuard === undefined) delete process.env.HARNESS__GUARD;
    else process.env.HARNESS__GUARD = previousGuard;
  });

  async function tempDir(prefix: string): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), `harness-reset-exec-${prefix}-`));
    cleanup.push(dir);
    return dir;
  }

  async function bootFs(root: string, commandLine: string[]) {
    const { bootstrapHarnessServer } = await import(
      "../../../src/backend/server/bootstrap"
    );
    const server = await bootstrapHarnessServer({
      profile: "base",
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      persistence: {
        adapter: "fs",
        root,
        alias: `reset-exec-${randomUUID()}`,
        watch: false,
      },
      commandLine,
    });
    openServers.push(server);
    return server;
  }

  it("removes existing data from an allowed symlink-free persistence root before boot when --reset-data is supplied", async () => {
    const home = await tempDir("home-reset");
    process.env.HARNESS__HOME = home;
    const root = join(home, "data");
    const nested = join(root, "nested");
    const sentinel = join(root, "sentinel.txt");
    await mkdir(nested, { recursive: true });
    await writeFile(sentinel, "old-session-data");
    await writeFile(join(nested, "state.json"), '{"stale":true}');

    const server = await bootFs(root, ["--reset-data"]);

    expect(server.config.resetData).toBe(true);
    await expect(access(sentinel)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(access(join(nested, "state.json"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("preserves existing data on default boot without the reset flag", async () => {
    const home = await tempDir("home-preserve");
    process.env.HARNESS__HOME = home;
    const root = join(home, "data");
    const sentinel = join(root, "sentinel.txt");
    await mkdir(root, { recursive: true });
    await writeFile(sentinel, "keep-me");

    const server = await bootFs(root, []);

    expect(server.config.resetData).toBe(false);
    await expect(access(sentinel)).resolves.toBeUndefined();
  });
});
