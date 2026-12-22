import "reflect-metadata";
import { DeepSeekLlmService } from "../../../support/llm-adapters";
import type {
  LlmRequest,
  LlmResponse,
} from "../../../../src/core/llm/LlmService";
import {
  computeCost,
  BUILTIN_MODEL_PRICING,
  priceKey,
} from "../../../../src/core/ai/pricing";
import { LlmRoutingService } from "../../../../src/core/ai/routing/LlmRoutingService";
import { EventBus } from "../../../../src/core/events/EventBus";
import type { SessionLogService } from "../../../../src/core/session/SessionLogService";

/**
 * Budgeted real-DeepSeek smoke for M4. Kept out of the default suite: it only
 * runs with both `HARNESS_LIVE_DEEPSEEK=1` and a `DEEPSEEK_API_KEY` present.
 * SAA-3209 owns the comprehensive live validation; this file is the capped
 * happy-path plus one forced-fallback case only.
 *
 * Hard budget: `maxTokens: 32` per call, and each scenario asserts the priced
 * cost stays under `MAX_COST_USD`.
 */
const LIVE =
  process.env.HARNESS_LIVE_DEEPSEEK === "1" &&
  typeof process.env.DEEPSEEK_API_KEY === "string" &&
  process.env.DEEPSEEK_API_KEY.length > 0;

const liveDescribe = LIVE ? describe : describe.skip;
const MAX_TOKENS = 32;
const MAX_COST_USD = 0.05;

jest.setTimeout(60000);

function priceOf(provider: string, model: string) {
  return BUILTIN_MODEL_PRICING[priceKey(provider, model)];
}

function request(model: string): LlmRequest {
  return {
    model,
    maxTokens: MAX_TOKENS,
    messages: [{ id: "user", role: "user", content: "Reply with the word pong." }],
  };
}

liveDescribe("live DeepSeek smoke (budgeted)", () => {
  let service: InstanceType<typeof DeepSeekLlmService>;

  beforeEach(async () => {
    service = new DeepSeekLlmService();
    await service.boot({
      provider: "deepseek",
      apiKey: process.env.DEEPSEEK_API_KEY,
      model: "deepseek-chat",
      baseUrl: process.env.DEEPSEEK_BASE_URL,
    } as any);
  });

  afterEach(async () => {
    await service.close?.();
  });

  it("completes one happy-path call inside the token and cost caps", async () => {
    let text = "";
    const response: LlmResponse = await service.stream(request("deepseek-chat"), (chunk) => {
      if (chunk.type === "text-delta") text += chunk.text;
    });

    expect(text.trim().length).toBeGreaterThan(0);
    expect(response.usage.outputTokens).toBeLessThanOrEqual(MAX_TOKENS);
    expect(response.usage.inputTokens + response.usage.outputTokens).toBeGreaterThan(0);

    const price = priceOf("deepseek", "deepseek-chat")!;
    const cost = computeCost(response.usage, price);
    expect(cost.totalCost).toBeLessThan(MAX_COST_USD);
  });

  it("falls back once from a forced primary failure to the real deepseek-chat", async () => {
    const bus = new EventBus();
    bus.clear();
    const sessions = {
      append: jest.fn(async () => undefined),
    } as unknown as SessionLogService;
    const routing = new LlmRoutingService();
    const dispose = routing.initialize({
      bus,
      sessions,
      defaults: {
        primary: { provider: "deepseek", model: "forced-primary-failure" },
        fallback: { provider: "deepseek", model: "deepseek-chat" },
      },
      providers: [
        {
          id: "deepseek",
          models: [{ model: "deepseek-chat" }, { model: "forced-primary-failure" }],
          defaultModel: "deepseek-chat",
        },
      ],
    });

    try {
      let calls = 0;
      const outcome = await routing.executeWithFallback({
        requestedRole: "primary",
        execute: async (selection) => {
          calls += 1;
          if (selection.model === "forced-primary-failure") {
            throw new Error("forced primary failure");
          }
          let text = "";
          const response = await service.stream(request(selection.model), (chunk) => {
            if (chunk.type === "text-delta") text += chunk.text;
          });
          return { text, usage: response.usage };
        },
      });

      expect(calls).toBe(2);
      expect(outcome.triggers).toHaveLength(1);
      expect(outcome.selection.model).toBe("deepseek-chat");
      expect(outcome.result.text.trim().length).toBeGreaterThan(0);

      const price = priceOf("deepseek", outcome.selection.model)!;
      expect(
        computeCost(outcome.result.usage, price).totalCost
      ).toBeLessThan(MAX_COST_USD);
    } finally {
      dispose();
      bus.clear();
    }
  });
});
