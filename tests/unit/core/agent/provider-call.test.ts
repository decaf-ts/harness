import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  AgentLoopService,
  PROVIDER_CALL_CHANNEL,
  type ProviderCallPayload,
} from "../../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { LlmRoutingService } from "../../../../src/backend/core/ai/routing/LlmRoutingService";
import { BudgetReachedError } from "../../../../src/shared/errors";

const bodies: Record<string, any>[] = [];

class RecordingService extends (ChatCompletionsLlmService as new () => any) {
  resolveConfig(explicit: any): any {
    return {
      ...super.resolveConfig(explicit),
      apiKey: "key",
      fetch: async (_url: string, init: any) => {
        bodies.push(JSON.parse(init.body));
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

describe("the channel before a call of a provider", () => {
  const alias = `provider-call-${randomUUID()}`;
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
        id: "reserve",
        models: ["reserve-model"],
        baseUrl: "https://reserve.invalid",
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

  it("a listener that throws stops the turn, with its message stored and no reserve tried", async () => {
    const { sessionId } = await sessions.createSession({
      model: "primary-model",
    });
    const seen: ProviderCallPayload[] = [];
    const message =
      'Budget reached: company reached 120 of 100 USD. Raise it in the settings, or in the card of the task, and send again.';
    const dispose = bus.register(
      PROVIDER_CALL_CHANNEL,
      "parallel",
      (payload: ProviderCallPayload) => {
        seen.push(payload);
        throw new BudgetReachedError(message);
      }
    );
    bodies.length = 0;
    let error: any;
    try {
      await new AgentLoopService().runTurn(sessionId, "hello", {
        model: { provider: "primary", model: "primary-model" },
        reserves: [{ provider: "reserve", model: "reserve-model" }],
      });
    } catch (caught: unknown) {
      error = caught;
    } finally {
      dispose();
    }

    expect(error?.message).toContain(message);
    expect(error).toBeInstanceOf(BudgetReachedError);
    expect(error?.code).toBe(402);
    expect(error?.noFallback).toBe(true);
    expect(bodies).toHaveLength(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      sessionId,
      provider: "primary",
      model: "primary-model",
    });
    expect(seen[0].agentId).toBeTruthy();
    expect(seen[0].turnId).toBeTruthy();

    const events = await sessions.history(sessionId);
    expect(
      events.some(
        (entry) =>
          entry.type === "user/message" &&
          JSON.stringify(entry.payload).includes("hello")
      )
    ).toBe(true);
    const ends = events.filter((entry) => entry.type === "turn/end");
    expect(ends).toHaveLength(1);
    expect(ends[0].payload).toMatchObject({
      status: "failed",
      finishReason: "error",
      error: { name: error?.name },
    });
    expect(
      (ends[0].payload as any).error.message
    ).toContain(message);
  });
});
