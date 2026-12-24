import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { libService } from "../../server/terminal-server-support";
import {
  bootHooksServer,
  configureHooks,
  createSession,
  hookConfig,
  messageText,
  readHookLog,
  runTurn,
  stopTurn,
  writeConfigFile,
  writeHookScript,
} from "./hooks-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-hooks-sub-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-hooks-sub-home-"));

const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__SANDBOX__MODE",
  "HOME",
] as const;
const ORIGINAL_ENV = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
);
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";
process.env.HOME = harnessHome;

async function waitFor<T>(
  probe: () => T | undefined | false,
  timeoutMs = 5000,
  label = "condition"
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = probe();
    if (value) return value as T;
    if (Date.now() >= deadline) {
      throw new Error(`Timed out waiting for ${label}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

describe("hooks subagent integration", () => {
  let harness: Awaited<ReturnType<typeof bootHooksServer>>;
  let server: any;
  let baseUrl = "";

  beforeAll(async () => {
    harness = await bootHooksServer();
    server = harness.server;
    baseUrl = harness.baseUrl;
  });

  afterAll(async () => {
    await harness?.close();
    for (const key of ENV_KEYS) {
      const original = ORIGINAL_ENV[key];
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    }
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  it("C13 subagent events per dialect", async () => {
    const dir = join(workspaceRoot, "c13");
    const claudeStart = writeHookScript(
      dir,
      "claude-start.js",
      `log({ payload });
      process.stdout.write(JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "SubagentStart",
          additionalContext: "subagent start context",
        },
      }));`
    );
    const claudeStop = writeHookScript(
      dir,
      "claude-stop.js",
      `log({ payload });
      process.stderr.write("stop observed only");
      process.exitCode = 2;`
    );
    const codexStart = writeHookScript(
      dir,
      "codex-start.js",
      `log({ payload });`
    );
    const codexStop = writeHookScript(
      dir,
      "codex-stop.js",
      `log({ payload });`
    );
    const claudeFile = writeConfigFile(dir, "claude-hooks.json", {
      SubagentStart: [{ hooks: [{ type: "command", command: claudeStart.command }] }],
      SubagentStop: [{ hooks: [{ type: "command", command: claudeStop.command }] }],
    });
    const codexFile = writeConfigFile(dir, "codex-hooks.json", {
      SubagentStart: [{ hooks: [{ type: "command", command: codexStart.command }] }],
      SubagentStop: [{ hooks: [{ type: "command", command: codexStop.command }] }],
    });
    await configureHooks(
      server,
      hookConfig([
        { id: "c13-claude", scope: "user", dialect: "claude-code", path: claudeFile },
        { id: "c13-codex", scope: "user", dialect: "codex", path: codexFile },
      ])
    );

    const childId = await createSession(baseUrl);
    const sessions = await libService<any>("harness-sessions");
    await sessions.append(childId, "subagent/descriptor", {
      parentSessionId: "parent-c13",
      context: "spawn",
      depth: 1,
    });

    const startEntries = await waitFor(
      () => {
        const entries = readHookLog(claudeStart.logPath);
        return entries.length > 0 ? entries : undefined;
      },
      5000,
      "claude SubagentStart hook"
    );
    expect(startEntries).toHaveLength(1);
    expect(startEntries[0].payload).toMatchObject({
      session_id: childId,
      hook_event_name: "SubagentStart",
      agent_id: childId,
      agent_type: "general-purpose",
    });

    const childTurn = await runTurn(baseUrl, "child prompt", [stopTurn()], {
      sessionId: childId,
    });
    expect(
      childTurn.events.some(
        (event) =>
          event.type === "developer/message" &&
          messageText(event.payload?.message).includes(
            "subagent start context"
          )
      )
    ).toBe(true);
    expect(
      childTurn.requests[0]?.messages.some((message: any) =>
        messageText(message).includes("subagent start context")
      )
    ).toBe(true);

    await sessions.append(childId, "subagent/end", {
      status: "done",
    });
    const stopEntries = await waitFor(
      () => {
        const entries = readHookLog(claudeStop.logPath);
        return entries.length > 0 ? entries : undefined;
      },
      5000,
      "claude SubagentStop hook"
    );
    expect(stopEntries).toHaveLength(1);
    expect(stopEntries[0].payload).toMatchObject({
      session_id: childId,
      hook_event_name: "SubagentStop",
      agent_id: childId,
      agent_type: "general-purpose",
      stop_hook_active: false,
    });

    // SubagentStop is observe only in claude-code: the block exit 2 had no effect.
    const afterStop = await runTurn(
      baseUrl,
      "after subagent stop",
      [stopTurn()],
      { sessionId: childId }
    );
    expect(afterStop.failure).toBeUndefined();
    expect(afterStop.requests).toHaveLength(1);

    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(readHookLog(codexStart.logPath)).toHaveLength(0);
    expect(readHookLog(codexStop.logPath)).toHaveLength(0);
  });
});
