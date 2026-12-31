import "reflect-metadata";
import { beforeEach, describe, expect, it } from "vitest";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { CostService } from "../../../../src/backend/core/cost/CostService";
import type { LlmTokenPrice } from "../../../../src/backend/core/ai/models";

const rates = (inputPerMillion: number, outputPerMillion: number): LlmTokenPrice => ({
  inputPerMillion,
  outputPerMillion,
  currency: "USD",
});

describe("CostService price layers", () => {
  let cost: CostService;
  const call = (usage: Record<string, unknown> = {}) =>
    cost.record({
      provider: "acme",
      model: "m",
      usage: { inputTokens: 1_000_000, outputTokens: 500_000, ...usage },
    });

  beforeEach(() => {
    cost = new CostService();
    cost.initialize({ bus: new EventBus() });
  });

  it("answers typed, else built-in, else catalog, else nothing", () => {
    cost.setModelPrices("catalog", "acme", { m: rates(1, 1) });
    expect(cost.priceFor("acme", "m")).toEqual(rates(1, 1));
    cost.registerPrice("acme", "m", rates(3, 3));
    expect(cost.priceFor("acme", "m")).toEqual(rates(3, 3));
    cost.setModelPrices("typed", "acme", { m: rates(2, 8) });
    expect(cost.priceFor("acme", "m")).toEqual(rates(2, 8));
    expect(call()).toMatchObject({ totalCost: 6, priceKnown: true });
    cost.setModelPrices("typed", "acme");
    expect(cost.priceFor("acme", "m")).toEqual(rates(3, 3));
    expect(cost.registeredPrice("acme", "m")).toEqual(rates(3, 3));
  });

  it("forgets only the provider and source it replaces", () => {
    cost.setModelPrices("typed", "bare", { m: rates(2, 8) });
    cost.setModelPrices("typed", "bare-2", { m: rates(4, 4) });
    cost.setModelPrices("typed", "bare", {});
    expect(cost.priceFor("bare", "m")).toBeUndefined();
    expect(cost.priceFor("bare-2", "m")).toEqual(rates(4, 4));
    expect(cost.record({ provider: "bare", model: "m", usage: { inputTokens: 1, outputTokens: 1 } })).toMatchObject({ totalCost: 0, priceKnown: false });
  });

  it("never gives a fast call a typed or catalog standard rate", () => {
    cost.setModelPrices("typed", "acme", { m: rates(2, 8) });
    cost.setModelPrices("catalog", "acme", { m: rates(1, 1) });
    expect(cost.priceFor("acme", "m", "fast")).toBeUndefined();
    expect(call({ serviceTier: "priority" })).toMatchObject({ totalCost: 0, priceKnown: false });
  });
});
