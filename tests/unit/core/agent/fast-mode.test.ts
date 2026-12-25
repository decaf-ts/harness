import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { TokenMeterService } from "../../../../src/backend/core/llm/TokenMeterService";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { LlmRoutingService } from "../../../../src/backend/core/ai/routing/LlmRoutingService";

const bodies: Record<string, any>[] = [];

/** Answers every turn here and records the wire body it was given. */
class RecordingService extends (ChatCompletionsLlmService as new () => any) {
  static fail = new Set<string>();

  resolveConfig(explicit: any): any {
    const provider = explicit?.provider ?? "provider";
    return {
      ...super.resolveConfig(explicit),
      apiKey: "key",
      fetch: async (_url: string, init: any) => {
        bodies.push(JSON.parse(init.body));
        if (RecordingService.fail.has(provider)) throw new Error("429 rate limit");
        return new Response(
          `data: ${JSON.stringify({
            service_tier: "priority",
            choices: [{ delta: { content: "ok" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 4, completion_tokens: 1 },
          })}\n\ndata: [DONE]\n\n`
        );
      },
    };
  }
}

describe("the server gate of the fast tier", () => {
  const alias = `fast-mode-${randomUUID()}`;
  let sessions: SessionLogService;
  let selector: LlmSelector;
  let meter: TokenMeterService;
  let undo: Array<() => void>;

  beforeAll(async () => {
    new EventBus().clear();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    meter = new TokenMeterService();
    meter.initialize({ sessions });
    new ToolRegistry().configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      maxConcurrent: 1,
    });
    selector = new LlmSelector();
    undo = [
      selector.registerProvider({
        kind: "llm-provider",
        id: "fast",
        models: ["fast-model", "plain-model"],
        fastModels: ["fast-model"],
        baseUrl: "https://provider.invalid",
        service: RecordingService,
      }),
      selector.registerProvider({
        kind: "llm-provider",
        id: "slow",
        models: ["slow-model"],
        baseUrl: "https://provider.invalid",
        service: RecordingService,
      }),
    ];
    await selector.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model" });
  });

  afterAll(() => {
    undo.forEach((dispose) => dispose());
    meter.dispose();
    Adapter.unregister(alias);
  });

  const run = async (
    provider: string,
    model: string,
    extra: Record<string, unknown> = {}
  ): Promise<{ sessionId: string; result: any }> => {
    bodies.length = 0;
    const { sessionId } = await sessions.createSession({ model });
    const result = await new AgentLoopService().runTurn(sessionId, "hello", {
      model: { provider, model },
      ...extra,
    });
    return { sessionId, result };
  };

  it("sends the fast tier only for a fast-capable model that asked for it", async () => {
    await run("fast", "fast-model", { fastMode: true });
    expect(bodies[0].service_tier).toBe("priority");

    await run("fast", "plain-model", { fastMode: true });
    expect(bodies[0]).not.toHaveProperty("service_tier");

    await run("fast", "fast-model");
    expect(bodies[0]).not.toHaveProperty("service_tier");

    await run("slow", "slow-model", { fastMode: true });
    expect(bodies[0]).not.toHaveProperty("service_tier");
  });

  it("keeps the served service tier on the assistant message usage", async () => {
    const { sessionId } = await run("fast", "fast-model", { fastMode: true });
    const history = await sessions.history(sessionId);
    const assistant = history.find((event) => event.type === "assistant/message");
    expect(assistant?.payload.usage).toMatchObject({ serviceTier: "priority" });
  });

  it("re-gates fast on each fallback selection", async () => {
    const routing = Service.get<LlmRoutingService>("harness-ai-routing");
    const disposeRouting = routing.initialize({ bus: new EventBus(), sessions });
    routing.setGlobalPolicy({ cheap: { provider: "slow", model: "slow-model" } });
    const previous = RecordingService.fail;
    RecordingService.fail = new Set(["fast"]);
    try {
      await run("fast", "fast-model", { fastMode: true });
    } finally {
      RecordingService.fail = previous;
      routing.setGlobalPolicy({});
      disposeRouting();
    }
    expect(bodies).toHaveLength(2);
    expect(bodies[0].service_tier).toBe("priority");
    expect(bodies[1]).not.toHaveProperty("service_tier");
  });

  it("does not carry fast mode to a later turn or another caller", async () => {
    const { sessionId } = await run("fast", "fast-model", { fastMode: true });
    expect(bodies[0].service_tier).toBe("priority");
    bodies.length = 0;
    await new AgentLoopService().runTurn(sessionId, "again", {
      model: { provider: "fast", model: "fast-model" },
    });
    expect(bodies[0]).not.toHaveProperty("service_tier");
  });
});
