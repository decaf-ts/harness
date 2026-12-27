import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { bootHarness, postJson, request, serverUrl, sessionsApi, type SessionsApiLike } from "./server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import type { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { GoalRoundDriverService } from "../../../src/backend/core/goal/GoalRoundDriverService";
import type { GoalService } from "../../../src/backend/core/goal/GoalService";
import type { InteractionService } from "../../../src/backend/core/interaction/InteractionService";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import { SESSION_LIVE_CHANNEL } from "../../../src/backend/core/session/liveState";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { SubagentService } from "../../../src/backend/core/subagent/SubagentService";
import { Tool, type ToolExecutionContext, type ToolOutput } from "../../../src/backend/core/tools/Tool";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-stop-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-stop-home-"));

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

/** Runs until its signal is aborted. */
class HoldTool extends Tool {
  override readonly name = "hold";
  override readonly description = "Runs until it is stopped";
  override readonly parameters = { type: "object", properties: {} };
  readonly held = new Set<string>();

  override async execute(_args: Record<string, any>, context: ToolExecutionContext): Promise<ToolOutput> {
    this.held.add(context.sessionId);
    await new Promise<void>((resolve) => {
      if (context.signal?.aborted) return resolve();
      context.signal?.addEventListener("abort", () => resolve(), { once: true });
    });
    this.held.delete(context.sessionId);
    throw new Error("stopped");
  }
}

describe("Stop of a session", () => {
  const environment = { ...process.env };
  const hold = new HoldTool();
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let api: SessionsApiLike;
  let baseUrl = "";
  let release: () => void;
  let llm: MockLlmService;
  const ends: Array<Promise<unknown>> = [];

  const agents = () => Service.get("harness-agents") as AgentLoopService;
  const sessions = () => Service.get("harness-sessions") as SessionLogService;
  const goals = () => Service.get("harness-goals") as GoalService;

  beforeAll(async () => {
    process.env.HARNESS__HOME = harnessHome;
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__GUARD = "auto";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `harness-stop-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
    api = await sessionsApi(server);
    release = (Service.get("harness-tools") as ToolRegistry).register(hold);
    llm = (Service.get("harness-llm") as LlmSelector).providerService as MockLlmService;
  });

  afterEach(async () => {
    await Promise.all(ends.splice(0));
    expect(llm.pendingResponses).toBe(0);
  });

  afterAll(async () => {
    release?.();
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    for (const key of Object.keys(process.env)) if (!(key in environment)) delete process.env[key];
    Object.assign(process.env, environment);
  });

  const open = async (extra: Record<string, unknown> = {}): Promise<string> =>
    (await sessions().createSession({ title: "stop", provider: "mock", model: "mock-model", ...extra } as never)).sessionId;
  const callsHold = (): void => llm.enqueue({ toolCalls: [{ id: `call-${randomUUID()}`, name: "hold", arguments: "{}" }], finishReason: "tool-calls" });
  const holding = (sessionId: string) => waitFor(async () => hold.held.has(sessionId), (held) => held, 10000);
  /** A turn nobody asked for through the routes: a goal, a webhook, a recovery, a schedule. */
  const run = async (sessionId: string, input: Parameters<AgentLoopService["runTurn"]>[1] = "go"): Promise<void> => {
    callsHold();
    ends.push(agents().runTurn(sessionId, input).catch(() => undefined));
    await holding(sessionId);
  };
  const stop = async (sessionId: string, messageId?: string): Promise<boolean> => {
    const { body } = await postJson<Record<string, any>>(`${baseUrl}/sessions/${sessionId}/turns/current/cancel`, messageId ? { messageId } : {});
    expect(Object.keys(body).sort()).toEqual(["cancelled", "sessionId"]);
    return body.cancelled;
  };
  const last = async (sessionId: string) => (await sessions().history(sessionId)).filter((event) => event.type === "turn/end").at(-1)?.payload.status;
  const inputOf = async (sessionId: string): Promise<string> =>
    (await sessions().history(sessionId)).filter((event) => event.type === "turn/start").at(-1)!.payload.inputId;

  it.each(["by its message", "without a name"])("ends a turn that did not come through the routes, %s", async (how) => {
    const id = await open();
    await run(id);
    expect(sessions().isTurnRunning(id)).toBe(true);
    const messageId = how === "by its message" ? await inputOf(id) : undefined;
    expect(await stop(id, messageId)).toBe(true);
    await waitFor(() => last(id), (status) => status === "cancelled", 10000);
    // The model is not asked again: nothing is left in its script and no answer is stored.
    expect((await sessions().history(id)).filter((event) => event.type === "assistant/message")).toHaveLength(1);
    expect(await stop(id, messageId)).toBe(false);
  });

  it("does not end another turn when the one it names is over", async () => {
    const id = await open();
    llm.enqueue({ text: "done", finishReason: "stop" });
    await agents().runTurn(id, { id: "first", content: "one" });
    await run(id, { id: "second", content: "two" });
    expect(await stop(id, "first")).toBe(false);
    expect(hold.held.has(id)).toBe(true);
    expect(await stop(id, "second")).toBe(true);
  });

  it("keeps an accepted message that has not begun in the log, once, when nothing runs", async () => {
    const id = await open();
    let go!: () => void;
    const gate = new Promise<void>((resolve) => (go = resolve));
    (api as unknown as { queues: Map<string, Promise<void>> }).queues.set(id, gate);
    const sent = await postJson<Record<string, any>>(`${baseUrl}/sessions/${id}/messages`, { content: "never" });
    expect(sent.status).toBe(201);
    expect(await stop(id)).toBe(true);
    go();
    await api.whenIdle(id);
    const history = await sessions().history(id);
    expect(history.map((event) => event.type)).toEqual(["user/message"]);
    expect(history[0]!.payload).toMatchObject({ id: sent.body.messageId, role: "user", content: "never", stopped: true });
  });

  it("is idle only after the turn a running turn enqueued has ended", async () => {
    const id = await open();
    let follow = true;
    const bus = Service.get("harness-event-bus") as EventBus;
    const detach = [
      bus.register("agent/turn-stopping", "emit", async (payload: any) => {
        if (payload.sessionId !== id || !follow) return;
        follow = false;
        await (Service.get("harness-session-api") as any).sendMessage(id, "correct it");
      }),
      // The follow-up turn waits for real I/O, as reading the instruction files does.
      bus.register("agent/pre-step", "waterfall", async (payload: any, next: any) => {
        if (payload.sessionId === id) await new Promise((resolve) => setTimeout(resolve, 50));
        return next();
      }),
    ];
    try {
      llm.enqueue({ text: "first answer", finishReason: "stop" });
      llm.enqueue({ text: "corrected answer", finishReason: "stop" });
      await postJson(`${baseUrl}/sessions/${id}/messages`, { content: "go" });
      await api.whenIdle(id);
      const history = await sessions().history(id);
      expect(history.filter((event) => event.type === "turn/end")).toHaveLength(2);
      expect(history.filter((event) => event.type === "assistant/message")).toHaveLength(2);
    } finally {
      detach.forEach((off) => off());
    }
  });

  it("stores the message once when stopped during the pre-step hook, and sends no request", async () => {
    const id = await open();
    let entered!: () => void;
    const inside = new Promise<void>((resolve) => (entered = resolve));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const detach = (Service.get("harness-event-bus") as EventBus).register(
      "agent/pre-step",
      "waterfall",
      async (payload: any) => {
        entered();
        await gate;
        return payload;
      }
    );
    try {
      const sent = await postJson<Record<string, any>>(`${baseUrl}/sessions/${id}/messages`, { content: "stopped in pre-step" });
      expect(sent.status).toBe(201);
      await inside;
      expect(await stop(id)).toBe(true);
      release();
      await api.whenIdle(id);
      await waitFor(() => last(id), (status) => status === "cancelled", 10000);
      const history = await sessions().history(id);
      expect(history.filter((event) => event.type === "user/message").map((event) => event.payload)).toEqual([
        { id: sent.body.messageId, role: "user", content: "stopped in pre-step" },
      ]);
      expect(history.filter((event) => event.type === "system/message")).toEqual([]);
      expect(history.filter((event) => event.type === "request/header")).toEqual([]);
      expect(history.filter((event) => event.type === "assistant/message")).toEqual([]);
    } finally {
      detach();
    }
  });

  it("keeps every waiting message when the running turn is stopped, storing each once", async () => {
    const id = await open();
    callsHold();
    const first = (await postJson<Record<string, any>>(`${baseUrl}/sessions/${id}/messages`, { content: "first" })).body.messageId as string;
    await holding(id);
    llm.enqueue({ text: "second answer", finishReason: "stop" });
    llm.enqueue({ text: "third answer", finishReason: "stop" });
    const second = (await postJson<Record<string, any>>(`${baseUrl}/sessions/${id}/messages`, { content: "second" })).body.messageId as string;
    const third = (await postJson<Record<string, any>>(`${baseUrl}/sessions/${id}/messages`, { content: "third" })).body.messageId as string;
    expect(await stop(id, first)).toBe(true);
    await waitFor(async () => {
      const history = await sessions().history(id);
      return history.filter((event) => event.type === "turn/end").length;
    }, (count) => count === 3, 10000);
    await api.whenIdle(id);
    const history = await sessions().history(id);
    const userIds = history
      .filter((event) => event.type === "user/message")
      .map((event) => String(event.payload?.id));
    expect(userIds).toEqual([first, second, third]);
    expect(history.filter((event) => event.type === "assistant/message")).toHaveLength(3);
    const replies = history
      .filter((event) => event.type === "assistant/message")
      .map((event) => JSON.stringify(event.payload?.message?.content ?? ""));
    expect(replies.some((content) => content.includes("second answer"))).toBe(true);
    expect(replies.some((content) => content.includes("third answer"))).toBe(true);
    expect(history.filter((event) => event.type === "turn/start").map((event) => event.payload?.inputId)).toEqual([first, second, third]);
    expect(history.filter((event) => event.type === "turn/end").map((event) => event.payload?.status)).toEqual(["cancelled", "done", "done"]);
  });

  it("pauses the goal of the session, and no other round begins", async () => {
    const id = await open();
    const goal = await goals().create(id, { objective: "ship it", maxGoalRounds: 5 });
    callsHold();
    const driver = Service.get("harness-goal-round-driver") as GoalRoundDriverService;
    const done = driver.run(id);
    await holding(id);
    expect(await stop(id)).toBe(true);
    const result = await done;
    expect(result.rounds).toBe(1);
    const after = await waitFor(() => goals().get(id), (view) => view?.phase === "paused", 10000);
    expect(after).toMatchObject({ id: goal.id, phase: "paused", activation: "disarmed" });
    expect((await sessions().history(id)).filter((event) => event.type === "turn/start")).toHaveLength(1);
  });

  it("keeps the goal when only a waiting message is stopped, and stores that message", async () => {
    const id = await open();
    await goals().create(id, { objective: "ship it", maxGoalRounds: 5 });
    await run(id);
    const sent = await postJson<Record<string, any>>(`${baseUrl}/sessions/${id}/messages`, { content: "later" });
    let go!: () => void;
    (api as unknown as { queues: Map<string, Promise<void>> }).queues.set(id, new Promise((resolve) => (go = resolve)));
    // The first message runs beside; the second one waits behind the gate.
    const waiting = (await postJson<Record<string, any>>(`${baseUrl}/sessions/${id}/messages`, { content: "waits" })).body.messageId;
    expect(await stop(id, waiting)).toBe(true);
    expect((await goals().get(id))?.phase).toBe("active");
    expect(hold.held.has(id)).toBe(true);
    go();
    await stop(id);
    await waitFor(async () => sent.body.messageId && !sessions().isTurnRunning(id), Boolean, 10000);
    await waitFor(
      async () => (await sessions().history(id)).filter((event) => event.type === "user/message" && event.payload?.id === waiting).length,
      (count) => count === 1,
      10000
    );
  });

  it("stops one sub-agent alone, and the conversation with all it started", async () => {
    const parent = await open();
    await run(parent);
    const subagents = Service.get("harness-subagents") as SubagentService;
    const begin = async (name: string, from = parent): Promise<string> => {
      callsHold();
      ends.push(subagents.spawn({ parentSessionId: from, prompt: name, maxDepth: 3, childSessionId: `${name}-${parent}` }).catch(() => undefined));
      await holding(`${name}-${parent}`);
      return `${name}-${parent}`;
    };
    const first = await begin("one");
    const second = await begin("two");
    const inner = await begin("inner", second);
    const fork = await open({ parentSessionId: parent, origin: "fork" });
    await run(fork);

    expect(await stop(first)).toBe(true);
    await waitFor(() => last(first), (status) => status === "cancelled", 10000);
    expect([parent, second, inner, fork].map((id) => hold.held.has(id))).toEqual([true, true, true, true]);

    expect(await stop(parent)).toBe(true);
    for (const id of [parent, second, inner]) await waitFor(() => last(id), (status) => status === "cancelled", 10000);
    // A fork is a conversation of its own.
    expect(hold.held.has(fork)).toBe(true);
    expect(await stop(fork)).toBe(true);
  });

  it("ends the question the stopped turn waited for", async () => {
    const id = await open();
    const interactions = Service.get("harness-interactions") as InteractionService;
    const detach = interactions.attachSurface();
    llm.enqueue({ toolCalls: [{ id: "ask", name: "ask_user", arguments: JSON.stringify({ questions: [{ question: "Go?" }] }) }], finishReason: "tool-calls" });
    ends.push(agents().runTurn(id, "ask me").catch(() => undefined));
    await waitFor(async () => interactions.answerable(id).length, (count) => count === 1, 10000);
    expect(await stop(id)).toBe(true);
    await waitFor(() => last(id), (status) => status === "cancelled", 10000);
    expect((await request<unknown[]>(`${baseUrl}/interactions?sessionId=${id}`)).body).toEqual([]);
    detach();
  });

  it("tells the readers of the list that nothing runs any more", async () => {
    const id = await open();
    const release = sessions().beginTurn(id, new AbortController());
    await new Promise((resolve) => setTimeout(resolve, 50));
    const seen: boolean[] = [];
    const watch = (Service.get("harness-event-bus") as EventBus)
      .observable<{ sessionId: string }>(SESSION_LIVE_CHANNEL)
      .subscribe((change) => change.sessionId === id && seen.push(sessions().isTurnRunning(id)));
    sessions().cancelRunningTurns(id, "test");
    release();
    await waitFor(async () => seen.length, (count) => count > 0, 2000);
    watch.unsubscribe();
    expect(seen.at(-1)).toBe(false);
  });

  it("knows a turn of any origin while it runs, and forgets one that never began", async () => {
    const id = await open();
    await run(id);
    expect((await request<Record<string, any>>(`${baseUrl}/sessions/${id}`)).body.running).toBe(true);
    await stop(id);
    await Promise.all(ends.splice(0));
    expect(sessions().isTurnRunning(id)).toBe(false);
    const bare = await sessions().createSession({ title: "no model", model: "" } as never);
    await agents().runTurn(bare.sessionId, "x", { llm: { modelName: "" } as never }).catch(() => undefined);
    expect(sessions().isTurnRunning(bare.sessionId)).toBe(false);
    expect(sessions().isTurnRunning(id)).toBe(false);
  });
});
