import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  AgentLoopService,
  DEFAULT_MAX_STOP_CONTINUATIONS,
  TURN_STOP_DECISION_EVENT,
  type AgentTurnStopDecision,
  type AgentTurnStopPayload,
} from "../../../../src/backend/core/agent/AgentLoopService";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { Tool, type ToolExecutionContext, type ToolOutput } from "../../../../src/backend/core/tools/Tool";
import type { SessionEvent } from "../../../../src/shared/session/models";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

class PingTool extends Tool {
  override readonly name = "ping";
  override readonly description = "Returns pong";
  override readonly parameters = {
    type: "object",
    properties: {},
    additionalProperties: false,
  };

  override async execute(
    _args: Record<string, any>,
    _context: ToolExecutionContext
  ): Promise<ToolOutput> {
    return { content: "pong" };
  }
}

describe("AgentLoopService turn stop decision", () => {
  const workspaceRoot = process.cwd();
  let bus: EventBus;
  let sessions: SessionLogService;
  let prompts: SystemPromptService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let adapterAlias: string;
  let sessionId: string;
  const cleanups: Array<() => void> = [];

  const bootMock = async (
    responses: Array<Record<string, any>>
  ): Promise<MockLlmService> => {
    const mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: responses as any,
    });
    return mock;
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-turn-stop-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    prompts = new SystemPromptService();
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    const ping = new PingTool();
    cleanups.push(tools.register(ping));
    cleanups.push(
      prompts.tools(() => ({
        schemas: [
          {
            name: ping.name,
            description: ping.description,
            parameters: ping.parameters,
          },
        ],
      }))
    );
    loop = new AgentLoopService();
    const session = await sessions.createSession({
      title: "stop decision",
      model: "mock-model",
    });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    while (cleanups.length) cleanups.pop()?.();
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  it("C12 turn-stop-decision continues and caps", async () => {
    const mock = await bootMock([
      { text: "first answer", finishReason: "stop" },
      { text: "second answer", finishReason: "stop" },
    ]);
    const seen: AgentTurnStopPayload[] = [];
    cleanups.push(
      bus.register<AgentTurnStopDecision>(
        TURN_STOP_DECISION_EVENT,
        "bail",
        (payload) => {
          seen.push({ ...payload });
          if (payload.continuations === 0) {
            return { continue: true, reason: "keep going", maxContinuations: 1 };
          }
          return undefined;
        }
      )
    );

    const result = await loop.runTurn(sessionId, "hello", {
      llm: mock,
      model: "mock-model",
    });

    expect(result.finishReason).toBe("stop");
    expect(result.steps).toBe(2);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatchObject({
      turnId: result.turnId,
      sessionId,
      steps: 1,
      continuations: 0,
    });
    expect(seen[1]).toMatchObject({ steps: 2, continuations: 1 });

    const events = await sessions.history(sessionId);
    const developer = events.filter(
      (event) => event.type === "developer/message"
    ) as SessionEvent[];
    expect(developer).toHaveLength(1);
    expect(developer[0].payload).toMatchObject({
      turnId: result.turnId,
      message: { role: "user", content: "keep going" },
    });
    const types = events.map((event) => event.type);
    expect(types.indexOf("developer/message")).toBeLessThan(
      types.lastIndexOf("step/start")
    );
  });

  it("ends the turn without a model call when agent/pre-step rejects", async () => {
    const mock = await bootMock([{ text: "not used", finishReason: "stop" }]);
    cleanups.push(
      bus.register("agent/pre-step", "waterfall", async () =>
        ({ kind: "reject" }) as never
      )
    );

    const result = await loop.runTurn(sessionId, "blocked input", {
      llm: mock,
      model: "mock-model",
    });

    expect(result.cancelled).toBe(true);
    expect(result.finishReason).toBe("aborted");
    expect(result.steps).toBe(0);
    const events = await sessions.history(sessionId);
    expect(events.some((event) => event.type === "request/header")).toBe(false);
    expect(events.some((event) => event.type === "assistant/message")).toBe(false);
    const end = events.find((event) => event.type === "turn/end");
    expect(end?.payload).toMatchObject({
      status: "cancelled",
      finishReason: "aborted",
      steps: 0,
    });
  });

  it("ends after the default cap of forced continuations", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const responses = Array.from(
      { length: DEFAULT_MAX_STOP_CONTINUATIONS + 2 },
      (_value, index) => ({ text: `answer ${index}`, finishReason: "stop" })
    );
    const mock = await bootMock(responses);
    cleanups.push(
      bus.register<AgentTurnStopDecision>(
        TURN_STOP_DECISION_EVENT,
        "bail",
        () => ({ continue: true, reason: "always" })
      )
    );

    const result = await loop.runTurn(sessionId, "hello", {
      llm: mock,
      model: "mock-model",
    });

    expect(result.steps).toBe(DEFAULT_MAX_STOP_CONTINUATIONS + 1);
    const events = await sessions.history(sessionId);
    expect(
      events.filter((event) => event.type === "developer/message")
    ).toHaveLength(DEFAULT_MAX_STOP_CONTINUATIONS);
    expect(result.finishReason).toBe("stop");
    warning.mockRestore();
  });

  it("passes input to agent/pre-step on step 0 only", async () => {
    const mock = await bootMock([
      {
        toolCalls: [
          { id: "call-1", name: "ping", arguments: "{}" },
        ],
        finishReason: "tool-calls",
      },
      { text: "done", finishReason: "stop" },
    ]);
    const payloads: Array<Record<string, any>> = [];
    cleanups.push(
      bus.register("agent/pre-step", "waterfall", async (payload: Record<string, any>, next) => {
        payloads.push(payload);
        return next();
      })
    );

    await loop.runTurn(sessionId, "hello input", {
      llm: mock,
      model: "mock-model",
    });

    expect(payloads).toHaveLength(2);
    expect(payloads[0].step).toBe(0);
    expect(payloads[0].input).toMatchObject({
      role: "user",
      content: "hello input",
    });
    expect(payloads[1].step).toBe(1);
    expect(payloads[1].input).toBeUndefined();
  });
});
