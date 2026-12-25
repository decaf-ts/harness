import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  Tool,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../../../src/backend/core/tools/Tool";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { GoalService } from "../../../../src/backend/core/goal/GoalService";
import { GoalRoundDriverService } from "../../../../src/backend/core/goal/GoalRoundDriverService";
import { waitFor } from "../../../unit/core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** Runs until its signal is aborted, as a command of the round does during the close. */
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

describe("integration: a goal round cut by the server close", () => {
  const cleanups: Array<() => void> = [];
  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let goals: GoalService;
  let driver: GoalRoundDriverService;
  let hold: HoldTool;
  let mock: MockLlmService;
  let alias: string;
  let sessionId: string;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    alias = `harness-goal-close-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias });
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    hold = new HoldTool();
    cleanups.push(tools.register(hold));
    const selector = new LlmSelector();
    await selector.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model" });
    mock = selector.providerService as MockLlmService;
    loop = new AgentLoopService();
    goals = new GoalService();
    cleanups.push(goals.initialize({ sessions, bus }));
    driver = new GoalRoundDriverService();
    cleanups.push(driver.initialize({ goals, agents: loop, sessions }));
    const session = await sessions.createSession({ title: "goal close", model: "mock-model" });
    sessionId = session.sessionId;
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

  it("leaves the goal active and armed when the server closes during its round", async () => {
    const goal = await goals.create(sessionId, {
      objective: "survive the close",
      maxGoalRounds: 5,
    });
    mock.enqueue({
      toolCalls: [{ id: "call-hold-close", name: "hold", arguments: "{}" }],
      finishReason: "tool-calls",
    });
    const done = driver.run(sessionId);
    await waitFor(() => hold.held.has(sessionId), Boolean, 5000);
    await loop.closeTurns();
    const result = await done;
    expect(result.rounds).toBe(1);
    const after = await goals.getFresh(sessionId);
    expect(after).toMatchObject({
      id: goal.id,
      phase: "active",
      activation: "armed",
      roundsStarted: 1,
    });
    expect(hold.held.has(sessionId)).toBe(false);
  });
});
