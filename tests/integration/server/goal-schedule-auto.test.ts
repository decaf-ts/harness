import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  bootHarness,
  postJson,
  serverUrl,
  toolsOf,
} from "./server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { GoalService } from "../../../src/backend/core/goal/GoalService";
import type { SessionsApiService } from "../../../src/backend/server/services/SessionsApiService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import {
  EventBus,
  SESSION_EVENT_CHANNEL,
} from "../../../src/backend/core/events/EventBus";
import {
  Tool,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../../src/backend/core/tools/Tool";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-goal-auto-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-goal-auto-home-"));

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

/** Completes the current goal from a tool call. */
class CompleteGoalTool extends Tool {
  readonly name = "complete_goal";
  readonly description = "Completes the current goal";
  readonly parameters = { type: "object", properties: {} };

  async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const goals = Service.get<GoalService>("harness-goals");
    const goal = await goals.get(context.sessionId);
    if (!goal) throw new Error("no goal");
    await goals.complete(context.sessionId, {
      id: goal.id,
      revision: goal.revision,
    });
    return { content: "completed" };
  }
}

/** Holds until its turn is aborted. */
class HoldTool extends Tool {
  readonly name = "hold";
  readonly description = "Holds until stopped";
  readonly parameters = { type: "object", properties: {} };
  readonly held = new Set<string>();

  async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    this.held.add(context.sessionId);
    await new Promise<void>((resolve) => {
      if (context.signal?.aborted) return resolve();
      context.signal?.addEventListener("abort", () => resolve(), { once: true });
    });
    this.held.delete(context.sessionId);
    throw new Error("stopped");
  }
}

describe("goals and schedules start their work in the running server", () => {
  const environment = { ...process.env };
  const hold = new HoldTool();
  const complete = new CompleteGoalTool();
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let releaseHold: () => void;
  let releaseComplete: () => void;
  const ends: Array<Promise<unknown>> = [];

  const llm = (): MockLlmService =>
    (Service.get("harness-llm") as LlmSelector).providerService as MockLlmService;
  const sessions = () => Service.get("harness-sessions") as SessionLogService;
  const goals = () => Service.get("harness-goals") as GoalService;

  const createSession = async (title: string): Promise<string> => {
    const created = await postJson<{ sessionId: string }>(
      `${baseUrl}/sessions`,
      { title, provider: "mock", model: "mock-model" }
    );
    expect(created.status).toBe(201);
    return created.body.sessionId;
  };

  const command = (sessionId: string, line: string) =>
    postJson<Record<string, any>>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`,
      { line }
    );

  beforeAll(async () => {
    process.env.HARNESS__HOME = harnessHome;
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__GUARD = "auto";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `harness-goal-auto-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
    const tools = Service.get("harness-tools") as ToolRegistry;
    releaseHold = tools.register(hold);
    releaseComplete = tools.register(complete);
  });

  afterEach(async () => {
    await Promise.all(ends.splice(0));
  });

  afterAll(async () => {
    releaseHold?.();
    releaseComplete?.();
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    for (const key of Object.keys(process.env)) if (!(key in environment)) delete process.env[key];
    Object.assign(process.env, environment);
  });

  it("/goal starts a round by itself and completes through the model", async () => {
    const sessionId = await createSession("goal auto complete");
    llm().enqueue({
      toolCalls: [{ id: "call-complete", name: "complete_goal", arguments: "{}" }],
      finishReason: "tool-calls",
    });
    llm().enqueue({ text: "All done.", finishReason: "stop" });
    const response = await command(sessionId, "/goal finish the automatic work");
    expect(response.status).toBe(200);
    expect(response.body.result.kind).toBe("success");
    const done = await waitFor(
      () => goals().get(sessionId),
      (view) => view?.phase === "complete",
      10000
    );
    expect(done).toMatchObject({
      phase: "complete",
      activation: "disarmed",
      roundsStarted: 1,
    });
    const events = await sessions().history(sessionId);
    expect(events.filter((event) => event.type === "turn/start")).toHaveLength(1);
    expect(
      events
        .filter((event) => event.type === "user/message")
        .map((event) => (event.payload as any).source?.kind)
    ).toEqual(["goal"]);
  });

  it("Stop pauses the automatic goal and no further round begins", async () => {
    const sessionId = await createSession("goal auto stop");
    llm().enqueue({
      toolCalls: [{ id: "call-hold", name: "hold", arguments: "{}" }],
      finishReason: "tool-calls",
    });
    await command(sessionId, "/goal stop me while working");
    await waitFor(() => hold.held.has(sessionId), Boolean, 10000);
    const stop = await postJson<{ cancelled: boolean }>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/turns/current/cancel`,
      {}
    );
    expect(stop.body.cancelled).toBe(true);
    const paused = await waitFor(
      () => goals().get(sessionId),
      (view) => view?.phase === "paused",
      10000
    );
    expect(paused).toMatchObject({ phase: "paused", activation: "disarmed" });
    await new Promise((resolve) => setTimeout(resolve, 150));
    const events = await sessions().history(sessionId);
    expect(events.filter((event) => event.type === "turn/start")).toHaveLength(1);
  });

  it("Stop from a turn/end listener pauses the goal between two rounds", async () => {
    const sessionId = await createSession("goal stop between rounds");
    const bus = Service.get<EventBus>("harness-event-bus");
    const api = Service.get<SessionsApiService>("harness-session-api");
    let stopping: Promise<{ sessionId: string; cancelled: boolean }> | undefined;
    const subscription = bus
      .observable<{ type?: string; sessionId?: string }>(SESSION_EVENT_CHANNEL)
      .subscribe((event) => {
        if (
          event?.type !== "turn/end" ||
          event.sessionId !== sessionId ||
          stopping
        ) {
          return;
        }
        // Once the turn has released its controller, Stop lands in the gap
        // before the driver starts the next round.
        stopping = (async () => {
          for (let spin = 0; spin < 10_000 && sessions().isTurnRunning(sessionId); spin += 1) {
            await Promise.resolve();
          }
          return api.cancelTurn(sessionId, {});
        })();
      });
    try {
      llm().enqueue({ text: "Round one done.", finishReason: "stop" });
      await command(sessionId, "/goal Stop between rounds");
      const pending = await waitFor(
        () => stopping,
        (value) => Boolean(value),
        5000,
        10
      );
      const stop = await pending;
      expect(stop.cancelled).toBe(false);
      const paused = await waitFor(
        () => goals().get(sessionId),
        (view) => view?.phase === "paused",
        10000
      );
      expect(paused).toMatchObject({
        phase: "paused",
        activation: "disarmed",
        roundsStarted: 1,
      });
      await new Promise((resolve) => setTimeout(resolve, 200));
      const events = await sessions().history(sessionId);
      expect(events.filter((event) => event.type === "turn/start")).toHaveLength(1);
      expect(
        events.filter(
          (event) =>
            event.type === "user/message" &&
            (event.payload as Record<string, any>).source?.kind === "goal"
        )
      ).toHaveLength(1);
    } finally {
      subscription.unsubscribe();
    }
  });

  it("/goal pause aborts the running round and /goal resume runs the next one", async () => {
    const sessionId = await createSession("goal auto pause resume");
    llm().enqueue({
      toolCalls: [{ id: "call-hold-2", name: "hold", arguments: "{}" }],
      finishReason: "tool-calls",
    });
    await command(sessionId, "/goal pause me while working");
    await waitFor(() => hold.held.has(sessionId), Boolean, 10000);
    await command(sessionId, "/goal pause");
    const paused = await waitFor(
      () => goals().get(sessionId),
      (view) => view?.phase === "paused",
      10000
    );
    expect(paused).toMatchObject({ phase: "paused", activation: "disarmed" });
    await waitFor(
      async () =>
        (await sessions().history(sessionId)).filter(
          (event) => event.type === "turn/end"
        ).length,
      (count) => count === 1,
      10000
    );
    llm().enqueue({
      toolCalls: [{ id: "call-complete-2", name: "complete_goal", arguments: "{}" }],
      finishReason: "tool-calls",
    });
    llm().enqueue({ text: "Resumed and finished.", finishReason: "stop" });
    await command(sessionId, "/goal resume");
    const done = await waitFor(
      () => goals().get(sessionId),
      (view) => view?.phase === "complete",
      10000
    );
    expect(done).toMatchObject({ phase: "complete", roundsStarted: 2 });
    const events = await sessions().history(sessionId);
    expect(events.filter((event) => event.type === "turn/start")).toHaveLength(2);
  });

  it("a schedule fires into an idle conversation and its turn answers", async () => {
    const sessionId = await createSession("schedule idle reply");
    llm().enqueue({ text: "Scheduled reply here.", finishReason: "stop" });
    const created = await (
      toolsOf().get("schedule_create") as {
        execute(args: object, context: object): Promise<{ content: string; isError?: boolean }>;
      }
    ).execute(
      {
        title: "Idle schedule",
        prompt: "Answer the scheduled message.",
        timing: { kind: "at", at: Date.now() + 1_200 },
      },
      { sessionId }
    );
    expect(created.isError).not.toBe(true);
    const assistant = await waitFor(
      async () =>
        (await sessions().history(sessionId)).filter(
          (event) => event.type === "assistant/message"
        ),
      (list) => list.length >= 1,
      15000
    );
    expect(assistant.length).toBeGreaterThanOrEqual(1);
    const events = await sessions().history(sessionId);
    const inputs = events
      .filter((event) => event.type === "turn/start")
      .map((event) => String(event.payload?.inputId));
    expect(inputs.some((id) => id.startsWith("schedule-message-"))).toBe(true);
    expect(JSON.stringify(events)).toContain("Scheduled reply here.");
  });
});
