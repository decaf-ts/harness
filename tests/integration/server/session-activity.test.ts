/**
 * @module harness/tests/integration/server/session-activity.test
 * @summary `GET /sessions/:id` tells whether a turn runs in this server and which accepted messages wait, with no
 * plugin beyond the base profile. A turn that a stopped server left open in the log does not run.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { bootHarness, postJson, request, serverUrl, sessionsApi } from "./server-support";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-activity-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-activity-home-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-activity-data-"));

process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface Activity {
  running: boolean;
  pendingMessages: string[];
}

describe("session activity over HTTP", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;

  const boot = (alias: string) =>
    bootHarness({
      persistence: { adapter: "fs", root: dataRoot, alias },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
  const llm = (): MockLlmService => (Service.get("harness-llm") as LlmSelector).providerService as MockLlmService;
  const activity = async (sessionId: string): Promise<Activity> => {
    const { body } = await request<Activity>(`${serverUrl(server)}/sessions/${sessionId}`);
    return { running: body.running, pendingMessages: body.pendingMessages };
  };
  const send = async (sessionId: string, content: string): Promise<string> =>
    (await postJson<{ messageId: string }>(`${serverUrl(server)}/sessions/${sessionId}/messages`, { content })).body
      .messageId;

  beforeAll(async () => {
    server = await boot(`activity-${randomUUID()}`);
  });

  afterAll(async () => {
    await server?.close();
    await Promise.all([workspaceRoot, harnessHome, dataRoot].map((folder) => removeDir(folder)));
    for (const key of ["HOME", "LLM__PROVIDER", "GUARD", "TOOLS__WORKSPACE_ROOT"]) delete process.env[`HARNESS__${key}`];
  });

  it("tells the running turn and the queued message, and nothing once both settled", async () => {
    const api = await sessionsApi(server);
    const sessionId = String((await postJson(`${serverUrl(server)}/sessions`, { title: "Activity" })).body.sessionId);
    expect(await activity(sessionId)).toEqual({ running: false, pendingMessages: [] });

    llm().enqueue({ text: "first", finishReason: "stop", delayMs: 10000 });
    const first = await send(sessionId, "one");
    const second = await send(sessionId, "two");
    await waitFor(async () => (await activity(sessionId)).running, Boolean, 8000, 20);
    expect(await activity(sessionId)).toEqual({ running: true, pendingMessages: [first, second] });

    await postJson(`${serverUrl(server)}/sessions/${sessionId}/turns/current/cancel`, { messageId: first });
    await api.whenIdle(sessionId);
    expect(await activity(sessionId)).toEqual({ running: false, pendingMessages: [] });
  });

  it("does not take for running a turn that a stopped server left open", async () => {
    const sessionId = String((await postJson(`${serverUrl(server)}/sessions`, { title: "Cut" })).body.sessionId);
    const { sessions } = server as unknown as {
      sessions: { append(id: string, type: string, payload: Record<string, unknown>): Promise<unknown> };
    };
    await sessions.append(sessionId, "turn/start", { turnId: "cut", sessionId });
    expect((await activity(sessionId)).running).toBe(true);

    await server.close();
    server = await boot(`activity-${randomUUID()}`);
    const events = (await request<Array<{ type: string }>>(`${serverUrl(server)}/sessions/${sessionId}/events`)).body;
    expect(events.at(-1)?.type).toBe("turn/start");
    expect(await activity(sessionId)).toEqual({ running: false, pendingMessages: [] });
  });
});
