import "reflect-metadata";
import { ValidationError } from "@decaf-ts/db-decorators";
import type { LlmUsage } from "../../../../src/core/llm/LlmService";
import {
  BUILTIN_MODEL_PRICING,
  computeCost,
  priceKey,
} from "../../../../src/core/ai/pricing";
import type { LlmTokenPrice } from "../../../../src/core/ai/models";
import { LLM_MODEL_CATALOG } from "../../../../src/shared/llm/models";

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
  });
});

describe("BUILTIN_MODEL_PRICING (unit)", () => {
  it.each(LLM_MODEL_CATALOG.map((model) => [model.id]))(
    "prices current DeepSeek catalog model %s with non-zero USD rates",
    (id) => {
      const price = BUILTIN_MODEL_PRICING[priceKey("deepseek", id)];

      expect(price).toBeDefined();
      expect(price.currency).toBe("USD");
      expect(price.inputPerMillion).toBeGreaterThan(0);
      expect(price.outputPerMillion).toBeGreaterThan(0);
    }
  );

  it("keeps the current DeepSeek catalog rates verbatim", () => {
    expect(
      BUILTIN_MODEL_PRICING[priceKey("deepseek", "deepseek-flash")]
    ).toEqual({
      inputPerMillion: 0.27,
      outputPerMillion: 1.1,
      cacheReadPerMillion: 0.07,
      currency: "USD",
    });
    expect(
      BUILTIN_MODEL_PRICING[priceKey("deepseek", "deepseek-v4-pro")]
    ).toEqual({
      inputPerMillion: 0.55,
      outputPerMillion: 2.19,
      cacheReadPerMillion: 0.14,
      currency: "USD",
    });
  });

  it.each([
    [
      "deepseek-chat",
      {
        inputPerMillion: 0.27,
        outputPerMillion: 1.1,
        cacheReadPerMillion: 0.07,
        currency: "USD",
      },
    ],
    [
      "deepseek-reasoner",
      {
        inputPerMillion: 0.55,
        outputPerMillion: 2.19,
        cacheReadPerMillion: 0.14,
        currency: "USD",
      },
    ],
  ])("keeps the legacy compatibility key %s priced", (id, expected) => {
    expect(BUILTIN_MODEL_PRICING[priceKey("deepseek", id)]).toEqual(expected);
  });
});
