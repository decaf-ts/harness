import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { TokenMeterService } from "../../../../src/backend/core/llm/TokenMeterService";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("TokenMeterService (real RAM session log)", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let meter: TokenMeterService;
  let adapterAlias: string;

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-token-meter-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    meter = new TokenMeterService();
    meter.initialize({ bus, sessions });
  });

  afterEach(() => {
    meter.dispose();
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  it("replays the real session log and reuses provider usage", async () => {
    const session = await sessions.createSession({ model: "mock-model" });
    const sessionId = session.sessionId;

    await sessions.append(sessionId, "turn/start", {
      turnId: "turn-1",
      model: "mock-model",
    });
    await sessions.append(sessionId, "step/start", {
      turnId: "turn-1",
      step: 0,
      stepId: "turn-1:0",
      model: "mock-model",
    });
    await sessions.append(sessionId, "user/message", {
      id: "user-1",
      role: "user",
      content: "hello",
    });
    await sessions.append(sessionId, "assistant/message", {
      message: {
        id: "assistant-1",
        role: "assistant",
        content: [{ type: "text", text: "hi" }],
      },
      usage: {
        inputTokens: 40,
        outputTokens: 8,
        cacheReadTokens: 2,
      },
      stepId: "turn-1:0",
    });

    const first = await meter.measure(sessionId);
    expect(first.baseline.kind).toBe("usage");
    expect(first.baseline.tokens).toBe(50);
    expect(first.totalTokens).toBe(50);
    expect(first.logRevision).toBe(4);

    const cached = meter.cachedPressure(sessionId);
    expect(cached).toBeDefined();
    expect(cached?.pressureTokens).toBe(42);

    const second = await meter.measure(sessionId);
    expect(second.totalTokens).toBe(50);
    expect(second.logRevision).toBe(4);

    const pressure = await meter.pressure(sessionId);
    expect(pressure.pressureTokens).toBe(42);
    expect(pressure.usage.outputTokens).toBe(8);
    expect(pressure.usage.uncachedInputTokens).toBe(40);
    expect(pressure.contextWindow).toBe(131_072);
    expect(pressure.occupancy).toBeGreaterThan(0);
  });

  it("records pressure from a real agent turn with provider usage", async () => {
    const prompts = new SystemPromptService();
    const tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
    });
    const loop = new AgentLoopService();
    const mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: [
        {
          text: "final answer",
          finishReason: "stop",
          usage: {
            inputTokens: 120,
            outputTokens: 15,
            cacheReadTokens: 5,
          },
        },
      ],
    });

    const session = await sessions.createSession({ model: "mock-model" });
    const result = await loop.runTurn(session.sessionId, "hello agent", {
      llm: mock,
      model: "mock-model",
    });

    expect(
      result.events.some((entry) => entry.type === "assistant/message")
    ).toBe(true);

    const pressure = await meter.pressure(session.sessionId);
    expect(pressure.model).toBe("mock-model");
    expect(pressure.pressureTokens).toBe(125);
    expect(pressure.usage.uncachedInputTokens).toBe(120);
    expect(pressure.usage.outputTokens).toBe(15);
    expect(pressure.usage.cacheReadTokens).toBe(5);
    expect(pressure.projectedTokens).toBeGreaterThanOrEqual(125);
    expect(pressure.contextWindow).toBe(131_072);
    expect(pressure.occupancy).toBeCloseTo(
      pressure.projectedTokens! / 131_072,
      12
    );

    void prompts;
    void tools;
  });

  it("exposes the estimator and per-model capacity helpers", () => {
    expect(
      meter.estimateMessage({ id: "u", role: "user", content: "hello world" })
    ).toBe(7);
    expect(meter.contextWindow("deepseek-chat")).toBe(1_048_576);
    expect(meter.contextWindow("mock-model")).toBe(131_072);
  });
});
