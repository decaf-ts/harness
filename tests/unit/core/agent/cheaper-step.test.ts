import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  AgentLoopService,
  PROVIDER_CALL_CHANNEL,
  PROVIDER_ROUTE_CHANNEL,
  TURN_STOP_DECISION_EVENT,
  type AgentTurnStopDecision,
  type ProviderCallPayload,
  type ProviderRoutePayload,
} from "../../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { LlmRoutingService } from "../../../../src/backend/core/ai/routing/LlmRoutingService";
import { LLM_FALLBACK_EVENT_TYPE } from "../../../../src/backend/core/ai/routing/LlmRoutingService";

const bodies: Record<string, any>[] = [];
let failedCheap = false;

class RecordingService extends (ChatCompletionsLlmService as new () => any) {
  resolveConfig(explicit: any): any {
    return {
      ...super.resolveConfig(explicit),
      apiKey: "key",
      fetch: async (_url: string, init: any) => {
        const body = JSON.parse(init.body);
        bodies.push(body);
        if (body.model === "cheap-model" && !failedCheap) {
          failedCheap = true;
          throw new Error("429 rate limit");
        }
        return new Response(
          `data: ${JSON.stringify({
            choices: [{ delta: { content: "ok" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 4, completion_tokens: 1 },
          })}\n\ndata: [DONE]\n\n`
        );
      },
    };
  }
}

describe("the budget choice before a step", () => {
  const alias = `cheaper-step-${randomUUID()}`;
  let bus: EventBus;
  let sessions: SessionLogService;
  let selector: LlmSelector;
  let undo: Array<() => void>;
  let routingUndo: () => void;

  beforeAll(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    new ToolRegistry().configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
    });
    selector = new LlmSelector();
    undo = [
      selector.registerProvider({
        kind: "llm-provider",
        id: "primary",
        models: ["primary-model"],
        baseUrl: "https://primary.invalid",
        service: RecordingService,
      }),
      selector.registerProvider({
        kind: "llm-provider",
        id: "cheap",
        models: ["cheap-model"],
        baseUrl: "https://cheap.invalid",
        service: RecordingService,
      }),
    ];
    await selector.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
    });
    const routing = Service.get<LlmRoutingService>("harness-ai-routing");
    routingUndo = routing.initialize({ bus, sessions });
  });

  afterAll(() => {
    routingUndo?.();
    undo.forEach((dispose) => dispose());
    Adapter.unregister(alias);
  });

  it("the reserve that is named is used for that step only, and the model of the agent comes after it", async () => {
    const { sessionId } = await sessions.createSession({
      model: "primary-model",
    });
    bodies.length = 0;
    failedCheap = false;
    let dispatches = 0;
    const disposeRoute = bus.register<ProviderRoutePayload>(
      PROVIDER_ROUTE_CHANNEL,
      "waterfall",
      async (payload, next) => {
        dispatches += 1;
        if (dispatches === 1) {
          return next({ ...payload, use: { provider: "cheap", model: "cheap-model" } });
        }
        return next();
      }
    );
    const disposeStop = bus.register<AgentTurnStopDecision>(
      TURN_STOP_DECISION_EVENT,
      "bail",
      (payload) =>
        payload.continuations === 0
          ? { continue: true, reason: "keep going", maxContinuations: 1 }
          : undefined
    );
    try {
      const result = await new AgentLoopService().runTurn(sessionId, "hello", {
        model: { provider: "primary", model: "primary-model" },
        reserves: [{ provider: "cheap", model: "cheap-model" }],
      });
      expect(result.steps).toBe(2);
    } finally {
      disposeRoute();
      disposeStop();
    }
    expect(dispatches).toBe(2);
    expect(bodies.map((body) => body.model)).toEqual([
      "cheap-model",
      "primary-model",
      "primary-model",
    ]);
    const history = await sessions.history(sessionId);
    const models = history
      .filter((event) => event.type === "request/header")
      .map((event) => event.payload?.header?.model);
    expect(models).toEqual(["cheap-model", "primary-model", "primary-model"]);
    const fallbacks = history.filter(
      (event) =>
        event.type === LLM_FALLBACK_EVENT_TYPE &&
        event.payload?.reason === "budget"
    );
    expect(fallbacks).toHaveLength(1);
    expect(fallbacks[0].payload).toMatchObject({
      reason: "budget",
      to: { provider: "cheap", model: "cheap-model" },
    });
  });

  it("the call before a provider has the signal of the turn", async () => {
    const { sessionId } = await sessions.createSession({
      model: "primary-model",
    });
    const seen: ProviderCallPayload[] = [];
    const requests: any[] = [];
    const controller = new AbortController();
    const disposeCall = bus.register<ProviderCallPayload>(
      PROVIDER_CALL_CHANNEL,
      "parallel",
      (payload) => {
        seen.push(payload);
      }
    );
    const disposeRequest = bus.register("agent/request", "serial", (payload) => {
      requests.push(payload);
      return undefined;
    });
    bodies.length = 0;
    failedCheap = true;
    try {
      await new AgentLoopService().runTurn(sessionId, "hello", {
        model: { provider: "primary", model: "primary-model" },
        signal: controller.signal,
        runId: "run-9",
      });
    } finally {
      disposeCall();
      disposeRequest();
    }
    expect(seen).toHaveLength(1);
    expect(requests).toHaveLength(1);
    expect(seen[0].signal).toBeDefined();
    expect(seen[0].signal).toBe(requests[0].signal);
    expect(seen[0].signal?.aborted).toBe(false);
    expect(seen[0].runId).toBe("run-9");
  });
});
