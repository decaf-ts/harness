import "reflect-metadata";
import { SessionEvent } from "../../../../src/shared/session/models";
import { DEFAULT_CONTEXT_WINDOW } from "../../../../src/shared/session/projections/constants";
import type { TokenMeterRequestHeader } from "../../../../src/shared/session/projections/interfaces";
import {
  SessionProjectionFold,
  estimateMessage,
  estimateToolsTokens,
  projectSessionEvents,
  resolveContextWindow,
} from "../../../../src/shared/session/projections/tokens";
import { buildRequestHeaderPayload } from "../../../../src/backend/core/agent/requestSnapshot";
import { describe, it, expect } from "vitest";

const SESSION_ID = "projection-session";

function event(
  seq: number,
  type: string,
  payload: Record<string, any>
): SessionEvent {
  return new SessionEvent({
    id: `${SESSION_ID}:${seq}`,
    sessionId: SESSION_ID,
    seq,
    type,
    payload,
    ts: 1_000 + seq,
  });
}

const userMessage = {
  id: "user-1",
  role: "user",
  content: "hello",
} as const;

const assistantText = [
  { type: "text", text: "hi there" },
] as Array<Record<string, any>>;

const assistantMessage = {
  id: "assistant-1",
  role: "assistant",
  content: assistantText,
} as const;

const assistantUsage = {
  inputTokens: 100,
  outputTokens: 20,
  cacheReadTokens: 10,
};

function usageSessionEvents(): SessionEvent[] {
  return [
    event(0, "turn/start", { model: "mock-model" }),
    event(1, "step/start", { model: "mock-model", stepId: "turn:0" }),
    event(2, "user/message", userMessage as unknown as Record<string, any>),
    event(3, "assistant/message", {
      message: assistantMessage,
      usage: assistantUsage,
      stepId: "turn:0",
    }),
  ];
}

describe("session token projections", () => {
  it("prices plain, block, and system content with the fixed heuristic", () => {
    expect(
      estimateMessage({ id: "u", role: "user", content: "hello world" })
    ).toBe(Math.ceil("hello world".length / 4) + 4);

    expect(
      estimateMessage({
        id: "a",
        role: "assistant",
        content: [{ type: "text", text: "hello world" }],
      })
    ).toBe(Math.ceil("hello world".length / 4) + 4 + 4);

    const systemText = "You are a careful and precise engineering assistant.";
    expect(
      estimateMessage({ id: "s", role: "system", content: systemText })
    ).toBe(Math.ceil(systemText.length / 4) + 4);

    expect(
      estimateMessage({ id: "e", role: "assistant", content: "" })
    ).toBe(4);
  });

  it("estimates long text within a four-characters-per-token tolerance band", () => {
    const text = "word ".repeat(400).trim();
    const tokens = estimateMessage({ id: "u", role: "user", content: text });
    expect(tokens).toBeGreaterThanOrEqual(Math.ceil(text.length / 6));
    expect(tokens).toBeLessThanOrEqual(Math.ceil(text.length / 3));
  });

  it("resolves a per-model context window with a documented default", () => {
    expect(resolveContextWindow("mock-model")).toBe(131_072);
    expect(resolveContextWindow("deepseek-chat")).toBe(1_048_576);
    expect(resolveContextWindow("unregistered-model")).toBe(
      DEFAULT_CONTEXT_WINDOW
    );
    expect(resolveContextWindow()).toBe(DEFAULT_CONTEXT_WINDOW);
  });

  it("reuses provider usage instead of re-estimating the whole surface", () => {
    const { measurement } = projectSessionEvents(usageSessionEvents(), {
      sessionId: SESSION_ID,
      model: "mock-model",
    });

    expect(measurement.baseline.kind).toBe("usage");
    expect(measurement.baseline.tokens).toBe(130);
    expect(measurement.surfaceDeltaTokens).toBe(0);
    expect(measurement.totalTokens).toBe(130);
    expect(measurement.surfaceTokens).toBeGreaterThan(0);
    expect(measurement.nodes.map((node) => node.role)).toEqual([
      "user",
      "assistant",
    ]);
  });

  it("applies a signed heuristic delta on top of the reused usage anchor", () => {
    const events = usageSessionEvents();
    const toolMessage = {
      id: "tool-1",
      role: "tool",
      content: "result text",
    };
    const followUp = { id: "user-2", role: "user", content: "again" };
    events.push(
      event(4, "tool/result", { message: toolMessage }),
      event(5, "user/message", followUp as unknown as Record<string, any>)
    );

    const { measurement } = projectSessionEvents(events, {
      sessionId: SESSION_ID,
      model: "mock-model",
    });

    const expectedDelta =
      estimateMessage(toolMessage as any) + estimateMessage(followUp as any);
    expect(measurement.baseline.kind).toBe("usage");
    expect(measurement.baseline.tokens).toBe(130);
    expect(measurement.surfaceDeltaTokens).toBe(expectedDelta);
    expect(measurement.totalTokens).toBe(130 + expectedDelta);
  });

  it("re-estimates when the request route changes", () => {
    const fold = new SessionProjectionFold(SESSION_ID, "mock-model");
    for (const entry of usageSessionEvents()) fold.apply(entry);

    const sameRoute = fold.measure();
    expect(sameRoute.baseline.kind).toBe("usage");

    const switchedRoute: TokenMeterRequestHeader = { model: "deepseek-chat" };
    const switched = fold.measure(switchedRoute);
    expect(switched.baseline.kind).toBe("estimated");
    expect(switched.totalTokens).toBe(switched.surfaceTokens);
  });

  it("projects provider-anchored pressure, occupancy, and usage totals", () => {
    const { pressure } = projectSessionEvents(usageSessionEvents(), {
      sessionId: SESSION_ID,
      model: "mock-model",
    });

    expect(pressure.sessionId).toBe(SESSION_ID);
    expect(pressure.model).toBe("mock-model");
    expect(pressure.pressureTokens).toBe(110);
    expect(pressure.projectedTokens).toBe(
      110 + estimateMessage(assistantMessage as any)
    );
    expect(pressure.contextWindow).toBe(131_072);
    expect(pressure.occupancy).toBeCloseTo(
      pressure.projectedTokens! / 131_072,
      12
    );
    expect(pressure.usage).toEqual({
      uncachedInputTokens: 100,
      outputTokens: 20,
      cacheReadTokens: 10,
      cacheWriteTokens: 0,
    });
  });

  it("applies a request/header payload and prices header.tools", () => {
    const tools = [
      {
        name: "echo",
        description: "Echo text back",
        parameters: { type: "object", properties: { text: { type: "string" } } },
      },
    ];
    const payload = buildRequestHeaderPayload({
      turnId: "turn-1",
      step: 0,
      stepId: "turn-1:0",
      agentId: "agent-1",
      sessionId: SESSION_ID,
      provider: "custom",
      model: "pdm",
      committedSystem: "final system prompt",
      request: {
        model: "pdm",
        messages: [userMessage as unknown as Record<string, any>],
        tools,
        prefix: true,
      },
    });
    const events = [
      event(0, "turn/start", { model: "mock-model" }),
      event(1, "request/header", payload as unknown as Record<string, any>),
      event(2, "user/message", userMessage as unknown as Record<string, any>),
    ];
    const fold = new SessionProjectionFold(SESSION_ID, "mock-model");
    for (const entry of events) fold.apply(entry);

    const measurement = fold.measure();
    const header = payload.header as TokenMeterRequestHeader;
    const toolsTokens = estimateToolsTokens(header);
    expect(fold.model).toBe("pdm");
    expect(toolsTokens).toBeGreaterThan(0);
    expect(measurement.baseline.kind).toBe("estimated");
    expect(measurement.baseline.tokens).toBe(
      toolsTokens + estimateMessage(userMessage as any)
    );
    expect(measurement.totalTokens).toBe(measurement.baseline.tokens);
  });

  it("honours a request/context capacity override for occupancy", () => {
    const events = usageSessionEvents();
    events.push(event(4, "request/context", { contextWindow: 1_000 }));

    const { pressure } = projectSessionEvents(events, {
      sessionId: SESSION_ID,
      model: "mock-model",
    });

    expect(pressure.contextWindow).toBe(1_000);
    expect(pressure.occupancy).toBeCloseTo(
      pressure.projectedTokens! / 1_000,
      12
    );
  });

  it("estimates pressure for a session with no provider usage yet", () => {
    const events = [
      event(0, "turn/start", { model: "mock-model" }),
      event(1, "user/message", userMessage as unknown as Record<string, any>),
    ];

    const { measurement, pressure } = projectSessionEvents(events, {
      sessionId: SESSION_ID,
      model: "mock-model",
    });

    expect(measurement.baseline.kind).toBe("estimated");
    expect(measurement.totalTokens).toBe(measurement.surfaceTokens);
    expect(pressure.pressureTokens).toBeUndefined();
    expect(pressure.projectedTokens).toBe(measurement.surfaceTokens);
    expect(pressure.contextWindow).toBe(131_072);
  });

  it("is replay-deterministic and ignores already-consumed events", () => {
    const events = usageSessionEvents();

    const first = new SessionProjectionFold(SESSION_ID, "mock-model");
    for (const entry of events) first.apply(entry);
    const second = new SessionProjectionFold(SESSION_ID, "mock-model");
    for (const entry of events) second.apply(entry);

    expect(first.measure()).toEqual(second.measure());
    expect(first.pressure()).toEqual(second.pressure());
    expect(first.logRevision).toBe(events.length);

    first.apply(events[3]);
    expect(first.logRevision).toBe(events.length);
    expect(first.measure().totalTokens).toBe(130);
  });
});
