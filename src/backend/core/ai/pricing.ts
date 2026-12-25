import type { LlmUsage } from "../llm/LlmService";
import { ValidationError } from "@decaf-ts/db-decorators";
import type { CostComputation, LlmTokenPrice } from "./models";

const MILLION = 1_000_000;

function assertRate(value: number | undefined, field: string): number {
  if (typeof value === "undefined") return 0;
  if (!Number.isFinite(value) || value < 0) {
    throw new ValidationError(
      `LlmTokenPrice.${field} must be a finite non-negative number`
    );
  }
  return value;
}

function assertUsage(value: number | undefined, field: string): number {
  if (typeof value === "undefined") return 0;
  if (!Number.isFinite(value) || value < 0) {
    throw new ValidationError(
      `LlmUsage.${field} must be a finite non-negative number`
    );
  }
  return value;
}

/**
 * @description Price one model call from its token usage and rate card
 * @summary Multiplies each usage counter by its per-million rate and divides by
 * one million. Missing usage or rates count as zero, an absent `currency`
 * defaults to `USD`, and a non-finite or negative rate or usage value raises a
 * {@link ValidationError} instead of producing a bogus cost.
 * @param {LlmUsage} usage - token counts reported for the call.
 * @param {LlmTokenPrice} price - per-million rates applied to `usage`.
 * @return {CostComputation} the per-category costs, their total, and the currency.
 * @function computeCost
 * @category AI
 */
export function computeCost(
  usage: LlmUsage,
  price: LlmTokenPrice
): CostComputation {
  if (!price || typeof price !== "object") {
    throw new ValidationError("A LlmTokenPrice is required to compute cost");
  }
  const currency = price.currency || "USD";
  const inputPerM = assertRate(price.inputPerMillion, "inputPerMillion");
  const outputPerM = assertRate(price.outputPerMillion, "outputPerMillion");
  const cacheReadPerM = assertRate(
    price.cacheReadPerMillion,
    "cacheReadPerMillion"
  );
  const cacheWritePerM = assertRate(
    price.cacheWritePerMillion,
    "cacheWritePerMillion"
  );
  const reasoningPerM = assertRate(
    price.reasoningPerMillion,
    "reasoningPerMillion"
  );

  const inputTokens = assertUsage(usage.inputTokens, "inputTokens");
  const outputTokens = assertUsage(usage.outputTokens, "outputTokens");
  const cacheReadTokens = assertUsage(usage.cacheReadTokens, "cacheReadTokens");
  const cacheWriteTokens = assertUsage(
    usage.cacheWriteTokens,
    "cacheWriteTokens"
  );
  const reasoningTokens = assertUsage(usage.reasoningTokens, "reasoningTokens");

  const inputCost = (inputTokens * inputPerM) / MILLION;
  const outputCost = (outputTokens * outputPerM) / MILLION;
  const cacheReadCost = (cacheReadTokens * cacheReadPerM) / MILLION;
  const cacheWriteCost = (cacheWriteTokens * cacheWritePerM) / MILLION;
  const reasoningCost = (reasoningTokens * reasoningPerM) / MILLION;

  return {
    inputCost,
    outputCost,
    cacheReadCost,
    cacheWriteCost,
    reasoningCost,
    totalCost:
      inputCost +
      outputCost +
      cacheReadCost +
      cacheWriteCost +
      reasoningCost,
    currency,
  };
}

/**
 * @description Build the registry key used to store and look up a model price
 * @summary Joins provider and model with `::`, matching the key the cost service
 * uses for its in-memory price map. A non-standard service tier appends
 * `#<tier>` (for example `<provider>::<model>#fast`), as the reference price
 * catalogue does.
 * @param {string} provider - the provider identifier.
 * @param {string} model - the model identifier within `provider`.
 * @param {string} [tier] - normalized price tier, when the call used a non-standard tier.
 * @return {string} the `"<provider>::<model>"` or `"<provider>::<model>#<tier>"` key.
 * @function priceKey
 * @category AI
 */
export function priceKey(provider: string, model: string, tier?: string): string {
  return tier ? `${provider}::${model}#${tier}` : `${provider}::${model}`;
}

/** Served tier names that mean standard pricing, or no tier at all. */
const STANDARD_TIERS = new Set([
  "default",
  "standard",
  "standard_only",
  "auto",
  "unspecified",
]);

/**
 * @description Normalize a served service tier to its price-tier name
 * @summary Standard and unspecified tiers return `undefined` (the base price
 * applies). `fast` and `priority` share the `fast` price row; any other served
 * tier keeps its own lower-case name, so a caller with no row for it prices the
 * call as unknown instead of charging the standard rate.
 * @param {string} [serviceTier] - the tier the provider reported serving the call.
 * @return {string | undefined} the price tier, or `undefined` for standard pricing.
 * @function priceTierOf
 * @category AI
 */
export function priceTierOf(serviceTier?: string): string | undefined {
  const tier = typeof serviceTier === "string" ? serviceTier.trim().toLowerCase() : "";
  if (!tier || STANDARD_TIERS.has(tier)) return undefined;
  return tier === "priority" || tier === "fast" ? "fast" : tier;
}

export const BUILTIN_MODEL_PRICING: Record<string, LlmTokenPrice> = {
  // Off-peak rates. The table holds one price per model, so a call made in the
  // peak hours costs twice what is shown here.
  [priceKey("deepseek", "deepseek-flash")]: {
    inputPerMillion: 0.15,
    outputPerMillion: 0.6,
    cacheReadPerMillion: 0.003,
    currency: "USD",
  },
  [priceKey("deepseek", "deepseek-v4-pro")]: {
    inputPerMillion: 0.66,
    outputPerMillion: 1.98,
    cacheReadPerMillion: 0.022,
    currency: "USD",
  },
  [priceKey("deepseek", "deepseek-chat")]: {
    inputPerMillion: 0.27,
    outputPerMillion: 1.1,
    cacheReadPerMillion: 0.07,
    currency: "USD",
  },
  [priceKey("deepseek", "deepseek-reasoner")]: {
    inputPerMillion: 0.55,
    outputPerMillion: 2.19,
    cacheReadPerMillion: 0.14,
    currency: "USD",
  },
  [priceKey("openai", "gpt-5-mini")]: {
    inputPerMillion: 0.25,
    outputPerMillion: 2,
    currency: "USD",
  },
  // Fast mode costs twice the standard rate for the same context length.
  [priceKey("openai", "gpt-5-mini", "fast")]: {
    inputPerMillion: 0.5,
    outputPerMillion: 4,
    currency: "USD",
  },
  [priceKey("openai", "gpt-5")]: {
    inputPerMillion: 1.25,
    outputPerMillion: 10,
    currency: "USD",
  },
  [priceKey("openai", "gpt-5", "fast")]: {
    inputPerMillion: 2.5,
    outputPerMillion: 20,
    currency: "USD",
  },
  [priceKey("mock", "mock-model")]: {
    inputPerMillion: 0,
    outputPerMillion: 0,
    currency: "USD",
  },
};
