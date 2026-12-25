import "reflect-metadata";
import { ValidationError } from "@decaf-ts/db-decorators";
import type { LlmUsage } from "../../../../src/backend/core/llm/LlmService";
import {
  BUILTIN_MODEL_PRICING,
  computeCost,
  priceKey,
  priceTierOf,
} from "../../../../src/backend/core/ai/pricing";
import { LLM_MODEL_CATALOG } from "../../../../src/shared/llm/models";
import type { LlmTokenPrice } from "../../../../src/backend/core/ai/models";
import { describe, it, expect } from "vitest";

const fullPrice: LlmTokenPrice = {
  inputPerMillion: 1,
  outputPerMillion: 2,
  cacheReadPerMillion: 0.5,
  cacheWritePerMillion: 0.25,
  reasoningPerMillion: 3,
  currency: "EUR",
};

const fullUsage: LlmUsage = {
  inputTokens: 1_000_000,
  outputTokens: 2_000_000,
  cacheReadTokens: 500_000,
  cacheWriteTokens: 250_000,
  reasoningTokens: 100_000,
};

describe("computeCost (unit)", () => {
  it("computes every token bucket and sums them into totalCost", () => {
    const cost = computeCost(fullUsage, fullPrice);

    expect(cost.inputCost).toBeCloseTo(1, 12);
    expect(cost.outputCost).toBeCloseTo(4, 12);
    expect(cost.cacheReadCost).toBeCloseTo(0.25, 12);
    expect(cost.cacheWriteCost).toBeCloseTo(0.0625, 12);
    expect(cost.reasoningCost).toBeCloseTo(0.3, 12);
    expect(cost.totalCost).toBeCloseTo(5.6125, 12);
    expect(cost.currency).toBe("EUR");
  });

  it("treats an omitted currency as USD", () => {
    const cost = computeCost(
      { inputTokens: 1_000_000, outputTokens: 0 },
      { inputPerMillion: 1, outputPerMillion: 1, currency: undefined as never }
    );

    expect(cost.currency).toBe("USD");
  });

  it("prices only the buckets with rates configured", () => {
    const cost = computeCost(
      { inputTokens: 1_000_000, outputTokens: 1_000_000 },
      { inputPerMillion: 2, outputPerMillion: 0, currency: "USD" }
    );

    expect(cost.inputCost).toBeCloseTo(2, 12);
    expect(cost.outputCost).toBe(0);
    expect(cost.cacheReadCost).toBe(0);
    expect(cost.cacheWriteCost).toBe(0);
    expect(cost.reasoningCost).toBe(0);
    expect(cost.totalCost).toBeCloseTo(2, 12);
  });

  it("treats absent usage buckets as zero", () => {
    const cost = computeCost(
      { inputTokens: 1_000_000, outputTokens: 0 },
      fullPrice
    );

    expect(cost.cacheReadCost).toBe(0);
    expect(cost.cacheWriteCost).toBe(0);
    expect(cost.reasoningCost).toBe(0);
    expect(cost.totalCost).toBeCloseTo(1, 12);
  });

  it("returns all-zero costs when no usage is reported", () => {
    const cost = computeCost({} as LlmUsage, fullPrice);

    expect(cost).toEqual({
      inputCost: 0,
      outputCost: 0,
      cacheReadCost: 0,
      cacheWriteCost: 0,
      reasoningCost: 0,
      totalCost: 0,
      currency: "EUR",
    });
  });

  describe("ValidationError guards", () => {
    it("requires a price object", () => {
      expect(() =>
        computeCost(fullUsage, undefined as unknown as LlmTokenPrice)
      ).toThrow(ValidationError);
      expect(() =>
        computeCost(fullUsage, null as unknown as LlmTokenPrice)
      ).toThrow(ValidationError);
    });

    it("rejects a negative rate", () => {
      expect(() =>
        computeCost(fullUsage, { ...fullPrice, inputPerMillion: -1 })
      ).toThrow(ValidationError);
      expect(() =>
        computeCost(fullUsage, { ...fullPrice, reasoningPerMillion: -0.5 })
      ).toThrow(/reasoningPerMillion/);
    });

    it("rejects a non-finite rate", () => {
      expect(() =>
        computeCost(fullUsage, {
          ...fullPrice,
          outputPerMillion: Number.POSITIVE_INFINITY,
        })
      ).toThrow(ValidationError);
      expect(() =>
        computeCost(fullUsage, {
          ...fullPrice,
          cacheReadPerMillion: Number.NaN,
        })
      ).toThrow(ValidationError);
    });

    it("rejects a negative usage bucket", () => {
      expect(() =>
        computeCost({ ...fullUsage, inputTokens: -1 }, fullPrice)
      ).toThrow(ValidationError);
      expect(() =>
        computeCost({ ...fullUsage, cacheWriteTokens: -10 }, fullPrice)
      ).toThrow(/cacheWriteTokens/);
    });

    it("rejects a non-finite usage bucket", () => {
      expect(() =>
        computeCost(
          { ...fullUsage, outputTokens: Number.POSITIVE_INFINITY },
          fullPrice
        )
      ).toThrow(ValidationError);
      expect(() =>
        computeCost({ ...fullUsage, reasoningTokens: Number.NaN }, fullPrice)
      ).toThrow(/reasoningTokens/);
    });
  });

  it("builds a stable provider::model price key", () => {
    expect(priceKey("deepseek", "deepseek-chat")).toBe(
      "deepseek::deepseek-chat"
    );
    expect(priceKey("a::b", "c")).toBe("a::b::c");
    expect(priceKey("openai", "gpt-5", "fast")).toBe("openai::gpt-5#fast");
  });

  it("normalizes a served tier to its price row", () => {
    expect(priceTierOf(undefined)).toBeUndefined();
    for (const standard of [
      "default",
      "standard",
      "standard_only",
      "auto",
      "unspecified",
      "flex",
      "batch",
      "scale",
      "some-new-tier",
    ]) {
      expect(priceTierOf(standard)).toBeUndefined();
    }
    expect(priceTierOf("priority")).toBe("fast");
    expect(priceTierOf("FAST")).toBe("fast");
  });

  it("prices cached tokens for the OpenAI base rows", () => {
    const cached = (provider: string, model: string, tier?: string) =>
      BUILTIN_MODEL_PRICING[priceKey(provider, model, tier)]?.cacheReadPerMillion;
    expect(cached("openai", "gpt-5")).toBe(0.125);
    expect(cached("openai", "gpt-5-mini")).toBe(0.025);
    expect(
      computeCost(
        { inputTokens: 600_000, outputTokens: 500_000, cacheReadTokens: 400_000 },
        BUILTIN_MODEL_PRICING[priceKey("openai", "gpt-5")]
      ).totalCost
    ).toBeCloseTo(0.75 + 5 + 0.05, 12);
  });

  it("has a price for every DeepSeek catalog model", () => {
    for (const { id } of LLM_MODEL_CATALOG) {
      expect(
        BUILTIN_MODEL_PRICING[priceKey("deepseek", id)]?.inputPerMillion
      ).toBeGreaterThan(0);
    }
  });
});
