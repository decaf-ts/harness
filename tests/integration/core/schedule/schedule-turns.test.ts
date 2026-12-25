import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { Tool, type ToolExecutionContext, type ToolOutput } from "../../../../src/backend/core/tools/Tool";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { ScheduleService } from "../../../../src/backend/core/schedule/ScheduleService";
import { waitFor } from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const NOW = Date.UTC(2026, 0, 1, 9, 0, 0);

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

describe("integration: a delivered schedule starts its turn", () => {
  const aliases: string[] = [];
  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let selector: LlmSelector;
  let mock: MockLlmService;
  let loop: AgentLoopService;
  let schedules: ScheduleService;
  let hold: HoldTool;
  let disposeHold: () => void;
  let sessionId: string;

  const trackAlias = (prefix: string): string => {
    const alias = `${prefix}-${randomUUID()}`;
    aliases.push(alias);
    return alias;
  };

  const bootSchedules = (alias: string, now: number): ScheduleService => {
    const next = new ScheduleService();
    next.initialize(
      { sessions, agents: loop } as any,
      { adapter: "ram", alias, autoStart: false, now: () => now }
    );
    return next;
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: trackAlias("harness-schedule-turns-sessions"),
    });
    new SystemPromptService();
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    hold = new HoldTool();
    disposeHold = tools.register(hold);
    selector = new LlmSelector();
    await selector.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
    });
    mock = selector.providerService as MockLlmService;
    loop = new AgentLoopService();
    const session = await sessions.createSession({
      title: "schedule turn target",
      provider: "mock",
      model: "mock-model",
    });
    sessionId = session.sessionId;
    schedules = bootSchedules(trackAlias("harness-schedule-turns"), NOW);
  });

  afterEach(async () => {
    disposeHold?.();
    if (schedules) await schedules.dispose();
    while (aliases.length) Adapter.unregister(aliases.pop()!);
  });

  it("starts a turn on an idle conversation and answers the scheduled message", async () => {
    mock.enqueue({ text: "Scheduled answer.", finishReason: "stop" });
    const created = await schedules.create({
      title: "Idle reminder",
      prompt: "Check the deployment.",
      timing: { kind: "at", at: NOW },
      target: { kind: "session", sessionId },
    });
    const tick = await schedules.deliverDue(NOW, { await: true });
    expect(tick.delivered).toBe(1);
    await waitFor(
      async () =>
        (await sessions.history(sessionId)).filter(
          (event) => event.type === "assistant/message"
        ).length,
      (count) => count >= 1,
      5000
    );
    const events = await sessions.history(sessionId);
    expect(
      events.filter((event) => event.type === "user/message").map((event) => (event.payload as any).source?.kind)
    ).toEqual(["schedule"]);
    expect(events.filter((event) => event.type === "turn/start")).toHaveLength(1);
    expect(
      JSON.stringify(
        events.filter((event) => event.type === "assistant/message").at(-1)?.payload
      )
    ).toContain("Scheduled answer.");
    expect(created.target).toEqual({ kind: "session", sessionId });
  });

  it("skips a busy conversation and leaves its schedule due for the next pass", async () => {
    mock.enqueue({
      toolCalls: [{ id: "call-hold", name: "hold", arguments: "{}" }],
      finishReason: "tool-calls",
    });
    mock.enqueue({ text: "Answer after the human turn.", finishReason: "stop" });
    const busy = loop.runTurn(sessionId, {
      id: "human-busy",
      content: "human busy",
    });
    await waitFor(() => hold.held.has(sessionId), Boolean, 5000);
    await schedules.create({
      title: "Busy reminder",
      prompt: "Do it after.",
      timing: { kind: "at", at: NOW },
      target: { kind: "session", sessionId },
    });
    const tick = await schedules.deliverDue(NOW, { await: true });
    expect(tick.delivered).toBe(0);
    expect(tick.skipped).toBe(1);
    expect(
      (await sessions.history(sessionId)).filter(
        (event) =>
          event.type === "user/message" &&
          (event.payload as any).source?.kind === "schedule"
      )
    ).toHaveLength(0);
    // Stop the busy turn and try again: the row stayed due and now delivers.
    sessions.cancelRunningTurns(sessionId, "test stop");
    await busy.catch(() => undefined);
    const next = await schedules.deliverDue(NOW, { await: true });
    expect(next.delivered).toBe(1);
    await waitFor(
      async () =>
        (await sessions.history(sessionId)).filter(
          (event) => event.type === "assistant/message"
        ).length,
      (count) => count >= 1,
      5000
    );
    const events = await sessions.history(sessionId);
    const inputs = events
      .filter((event) => event.type === "turn/start")
      .map((event) => String(event.payload?.inputId));
    expect(inputs[0]).toBe("human-busy");
    expect(inputs[1]).toMatch(/^schedule-message-/);
  });

  it("delivers a due schedule for an idle conversation while another target is busy", async () => {
    const idleSession = await sessions.createSession({
      title: "idle schedule target",
      provider: "mock",
      model: "mock-model",
    });
    mock.enqueue({
      toolCalls: [{ id: "call-hold-busy", name: "hold", arguments: "{}" }],
      finishReason: "tool-calls",
    });
    mock.enqueue({ text: "Idle target answer.", finishReason: "stop" });
    mock.enqueue({ text: "Busy target answer later.", finishReason: "stop" });
    const busy = loop.runTurn(sessionId, {
      id: "human-busy-other",
      content: "human busy",
    });
    await waitFor(() => hold.held.has(sessionId), Boolean, 5000);
    await schedules.create({
      title: "Busy target reminder",
      prompt: "Wait until idle.",
      timing: { kind: "at", at: NOW },
      target: { kind: "session", sessionId },
    });
    await schedules.create({
      title: "Idle target reminder",
      prompt: "Run now.",
      timing: { kind: "at", at: NOW },
      target: { kind: "session", sessionId: idleSession.sessionId },
    });
    const started = Date.now();
    const tick = await schedules.deliverDue(NOW, { await: true });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(tick.delivered).toBe(1);
    expect(tick.skipped).toBe(1);
    await waitFor(
      async () =>
        (await sessions.history(idleSession.sessionId)).filter(
          (event) => event.type === "assistant/message"
        ).length,
      (count) => count >= 1,
      5000
    );
    expect(
      (await sessions.history(sessionId)).filter(
        (event) =>
          event.type === "user/message" &&
          (event.payload as any).source?.kind === "schedule"
      )
    ).toHaveLength(0);
    sessions.cancelRunningTurns(sessionId, "test stop");
    await busy.catch(() => undefined);
  });

  it("delivers a missed schedule once after a restart and starts its turn", async () => {
    mock.enqueue({ text: "Missed schedule answer.", finishReason: "stop" });
    const alias = trackAlias("harness-schedule-turns-restart");
    const first = bootSchedules(alias, NOW);
    await first.create({
      title: "Missed reminder",
      prompt: "Run after boot.",
      timing: { kind: "at", at: NOW - 60_000 },
      target: { kind: "session", sessionId },
    });
    await first.dispose();
    const restarted = bootSchedules(alias, NOW);
    schedules = restarted;
    const tick = await restarted.deliverDue(NOW, { await: true });
    expect(tick.delivered).toBe(1);
    await waitFor(
      async () =>
        (await sessions.history(sessionId)).filter(
          (event) => event.type === "assistant/message"
        ).length,
      (count) => count >= 1,
      5000
    );
    const events = await sessions.history(sessionId);
    const scheduled = events.filter(
      (event) =>
        event.type === "user/message" &&
        (event.payload as any).source?.kind === "schedule"
    );
    expect(scheduled).toHaveLength(1);
    expect(events.filter((event) => event.type === "turn/start")).toHaveLength(1);
  });
});
