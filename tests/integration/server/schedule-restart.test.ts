import "reflect-metadata";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarness, toolsOf } from "./server-support";
import { afterAll, describe, expect, test, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-schedule-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-schedule-home-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-schedule-data-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

const tool = (name: string) =>
  toolsOf().get(name) as {
    execute(args: object, context: object): Promise<{ content: string }>;
  };

function boot() {
  return bootHarness({
    persistence: { adapter: "fs", root: dataRoot, alias: "schedule-restart" },
    port: 0,
    host: "127.0.0.1",
    profile: "base",
    patchPath: false,
    pluginRoots: [],
  });
}

describe("schedules across a restart", () => {
  afterAll(() => {
    for (const directory of [workspaceRoot, harnessHome, dataRoot]) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("lists a schedule saved before the restart, under the persistence root", async () => {
    const first = await boot();
    await first.sessions.createSession({
      sessionId: "session-schedule-restart",
      title: "Schedule target",
    });
    await tool("schedule_create").execute(
      {
        title: "Survives a restart",
        prompt: "ping",
        timing: { kind: "at", at: Date.now() + 86_400_000 },
      },
      { sessionId: "session-schedule-restart" }
    );
    await first.close();

    const second = await boot();
    try {
      const listed = await tool("schedule_list").execute({}, {});
      expect(listed.content).toContain("Survives a restart");
      expect(readdirSync(dataRoot)).toEqual(["fs"]);
    } finally {
      await second.close();
    }
  });
});
