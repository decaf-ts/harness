import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { Tool, type ToolExecutionContext, type ToolOutput } from "../../../../src/backend/core/tools/Tool";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { GoalService } from "../../../../src/backend/core/goal/GoalService";
import { GoalRoundDriverService } from "../../../../src/backend/core/goal/GoalRoundDriverService";
import { registerGoalTools } from "../../../../src/backend/core/goal/tools";
import type { SessionEvent } from "../../../../src/shared/session/models";
import { waitFor } from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** Completes the current goal from a tool call of its round. */
class CompleteTool extends Tool {
  readonly name = "complete_goal";
  readonly description = "Completes the current goal";
  readonly parameters = { type: "object", properties: {} };

  constructor(private readonly goals: GoalService) {
    super();
  }

  async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const goal = await this.goals.get(context.sessionId);
    if (!goal) throw new Error("no goal");
    await this.goals.complete(context.sessionId, {
      id: goal.id,
      revision: goal.revision,
    });
    return { content: "completed" };
  }
}

/** A tool that holds until the turn signal aborts. */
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

const roundsOf = (events: SessionEvent[]): Array<{ round: number; revision: number }> =>
  events
    .filter(
      (event) =>
        event.type === "user/message" &&
        (event.payload as Record<string, any>).source?.kind === "goal"
    )
    .map((event) => {
      const source = (event.payload as Record<string, any>).source;
      return { round: source.round, revision: source.revision };
    });

describe("integration: goal rounds start by themselves and run to rest", () => {
  const cleanups: Array<() => void> = [];
  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let goals: GoalService;
  let driver: GoalRoundDriverService;
  let selector: LlmSelector;
  let mock: MockLlmService;
  let hold: HoldTool;
  let alias: string;
  let sessionId: string;

  const bootMock = async (responses: Array<Record<string, any>>): Promise<void> => {
    for (const response of responses) mock.enqueue(response as any);
  };

  const armDriver = (): void => {
    driver = new GoalRoundDriverService();
    track(driver.initialize({ goals, agents: loop, sessions, bus }));
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    alias = `harness-goal-auto-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias });
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    hold = new HoldTool();
    track(tools.register(hold));
    selector = new LlmSelector();
    await selector.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
    });
    mock = selector.providerService as MockLlmService;
    loop = new AgentLoopService();
    goals = new GoalService();
    track(goals.initialize({ sessions, bus }));
    track(registerGoalTools(tools, { goals }));
    armDriver();
    const session = await sessions.createSession({
      title: "automatic goal",
      model: "mock-model",
    });
    sessionId = session.sessionId;
    // An agent exists before the goal is created, as for a goal made from a turn.
    await new Promise<void>((resolve) => {
      const dispose = bus.register("agent/created", "emit", () => {
        dispose();
        resolve();
      });
      loop.createAgent({ sessionId, model: "mock-model" });
    });
  });

  afterEach(() => {
    while (cleanups.length) cleanups.pop()?.();
    bus.clear();
    Adapter.unregister(alias);
  });

  it("runs rounds without an explicit call until the model completes the goal", async () => {
    track(tools.register(new CompleteTool(goals)));
    await bootMock([
      {
        toolCalls: [
          { id: "call-complete", name: "complete_goal", arguments: "{}" },
        ],
        finishReason: "tool-calls",
      },
      { text: "Goal complete.", finishReason: "stop" },
    ]);
    const goal = await goals.create(sessionId, {
      objective: "automatic completion",
      maxGoalRounds: 4,
    });
    const done = await waitFor(
      () => goals.get(sessionId),
      (view) => view?.phase === "complete",
      5000
    );
    expect(done).toMatchObject({
      id: goal.id,
      phase: "complete",
      activation: "disarmed",
      roundsStarted: 1,
    });
    const events = await sessions.history(sessionId);
    expect(roundsOf(events)).toEqual([{ round: 1, revision: 1 }]);
  });

  it("blocks with round-limit at the configured cap and never continues", async () => {
    await bootMock([
      { text: "round one", finishReason: "stop" },
      { text: "round two", finishReason: "stop" },
      { text: "must not run", finishReason: "stop" },
    ]);
    const goal = await goals.create(sessionId, {
      objective: "reach the cap",
      maxGoalRounds: 2,
    });
    const blocked = await waitFor(
      () => goals.get(sessionId),
      (view) => view?.phase === "blocked",
      5000
    );
    expect(blocked).toMatchObject({
      id: goal.id,
      roundsStarted: 2,
      activation: "disarmed",
      blockedReason: {
        code: "round-limit",
        message: "Goal reached its configured limit of 2 rounds.",
      },
    });
    expect(mock.pendingResponses).toBe(1);
    const events = await sessions.history(sessionId);
    expect(roundsOf(events).map((entry) => entry.round)).toEqual([1, 2]);
  });

  it("disarms the goal when a round fails, keeping it active for a human resume", async () => {
    await bootMock([{ error: "provider down", finishReason: "stop" }]);
    const goal = await goals.create(sessionId, {
      objective: "survive a provider error",
      maxGoalRounds: 5,
    });
    const after = await waitFor(
      () => goals.get(sessionId),
      (view) => view?.activation === "disarmed",
      5000
    );
    expect(after).toMatchObject({
      id: goal.id,
      phase: "active",
      activation: "disarmed",
      roundsStarted: 1,
    });
    const events = await sessions.history(sessionId);
    expect(events.filter((event) => event.type === "turn/start")).toHaveLength(1);
  });

  it("pauses and aborts the running round when the host pauses the goal", async () => {
    await bootMock([
      {
        toolCalls: [{ id: "call-hold", name: "hold", arguments: "{}" }],
        finishReason: "tool-calls",
      },
    ]);
    const goal = await goals.create(sessionId, {
      objective: "paused mid-round",
      maxGoalRounds: 5,
    });
    await waitFor(() => hold.held.has(sessionId), Boolean, 5000);
    await goals.pause(sessionId, { id: goal.id, revision: goal.revision });
    const paused = await waitFor(
      () => goals.get(sessionId),
      (view) => view?.phase === "paused",
      5000
    );
    expect(paused).toMatchObject({ phase: "paused", activation: "disarmed" });
    await waitFor(
      async () => {
        const events = await sessions.history(sessionId);
        return events.filter((event) => event.type === "turn/end").length;
      },
      (count) => count === 1,
      5000
    );
    const events = await sessions.history(sessionId);
    expect(events.filter((event) => event.type === "turn/start")).toHaveLength(1);
  });

  it("keeps an active goal disarmed after a restart and runs it again only on resume", async () => {
    await bootMock([
      { text: "resumed round one", finishReason: "stop" },
      { text: "resumed round two", finishReason: "stop" },
    ]);
    // Persist an active goal, then drop the live services: the next boot reads it.
    const created = await goals.create(sessionId, {
      objective: "after restart",
      maxGoalRounds: 2,
    });
    // Drop the live driver and goal service: a fresh boot over the same log.
    while (cleanups.length) cleanups.pop()?.();
    const restartedSession = sessionId;
    const restartedAlias = alias;
    goals = new GoalService();
    track(goals.initialize({ sessions, bus }));
    track(registerGoalTools(tools, { goals }));
    armDriver();
    const persisted = await goals.get(restartedSession);
    expect(persisted).toMatchObject({
      id: created.id,
      phase: "active",
      activation: "disarmed",
      roundsStarted: 0,
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const quiet = await sessions.history(restartedSession);
    expect(roundsOf(quiet)).toEqual([]);

    await goals.resume(restartedSession, {
      id: created.id,
      revision: created.revision,
    });
    const blocked = await waitFor(
      () => goals.get(restartedSession),
      (view) => view?.phase === "blocked",
      5000
    );
    expect(blocked).toMatchObject({
      phase: "blocked",
      roundsStarted: 2,
      blockedReason: { code: "round-limit" },
    });
    expect(restartedAlias).toBe(alias);
  });

  it("lets a human turn queued mid-goal finish before the next round starts", async () => {
    await bootMock([
      { text: "goal round one", finishReason: "stop", delayMs: 250 },
      { text: "human answer", finishReason: "stop" },
      { text: "goal round two", finishReason: "stop" },
    ]);
    const goal = await goals.create(sessionId, {
      objective: "yield to the human",
      maxGoalRounds: 2,
    });
    await waitFor(
      async () =>
        (await sessions.history(sessionId)).filter(
          (event) => event.type === "turn/start"
        ).length,
      (count) => count >= 1,
      5000
    );
    const human = loop.runTurn(sessionId, { id: "human-mid-goal", content: "human" });
    const blocked = await waitFor(
      () => goals.get(sessionId),
      (view) => view?.phase === "blocked",
      8000
    );
    await human;
    expect(blocked).toMatchObject({
      id: goal.id,
      phase: "blocked",
      roundsStarted: 2,
    });
    const events = await sessions.history(sessionId);
    const inputs = events
      .filter((event) => event.type === "turn/start")
      .map((event) => String(event.payload?.inputId));
    expect(inputs[0]).toBe(`goal-round-${goal.id}-1`);
    expect(inputs[1]).toBe("human-mid-goal");
    expect(inputs[2]).toBe(`goal-round-${goal.id}-2`);
  });
});
