import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { CostService } from "../../../../src/backend/core/cost/CostService";

describe("CostService.quote", () => {
  it("prices a call with the shared arithmetic including cached tokens, without recording a row", () => {
    const service = new CostService();
    service.registerPrice("openai", "gpt-x", {
      inputPerMillion: 2,
      outputPerMillion: 4,
      cacheReadPerMillion: 1,
      currency: "USD",
    });
    const quote = service.quote({
      provider: "openai",
      model: "gpt-x",
      usage: {
        inputTokens: 1_000_000,
        outputTokens: 500_000,
        cacheReadTokens: 1_000_000,
      },
    });
    expect(quote).toEqual({ priceKnown: true, totalCost: 5, currency: "USD" });
    expect(service.rows()).toEqual([]);
  });

  it("answers priceKnown false with no amount when no price is known", () => {
    const service = new CostService();
    const quote = service.quote({
      provider: "other",
      model: "missing",
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    expect(quote).toEqual({ priceKnown: false });
    expect(quote.totalCost).toBeUndefined();
    expect(quote.currency).toBeUndefined();
  });

  it("answers priceKnown false for a fast call with no fast price row", () => {
    const service = new CostService();
    service.registerPrice("openai", "gpt-x", {
      inputPerMillion: 1,
      outputPerMillion: 2,
      currency: "USD",
    });
    const quote = service.quote({
      provider: "openai",
      model: "gpt-x",
      usage: { inputTokens: 10, outputTokens: 5, serviceTier: "priority" },
    });
    expect(quote).toEqual({ priceKnown: false });
  });
});
