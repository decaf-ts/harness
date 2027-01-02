import type { TokenUsageBuckets } from "./interfaces";

export function toFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function toPositiveInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : undefined;
}

export function asUsage(value: unknown): TokenUsageBuckets | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const inputTokens = toFiniteNumber(record["inputTokens"]);
  const outputTokens = toFiniteNumber(record["outputTokens"]);
  if (inputTokens === undefined || outputTokens === undefined) {
    return undefined;
  }
  const usage: TokenUsageBuckets = { inputTokens, outputTokens };
  const totalTokens = toFiniteNumber(record["totalTokens"]);
  if (totalTokens !== undefined) usage.totalTokens = totalTokens;
  const cacheReadTokens = toFiniteNumber(record["cacheReadTokens"]);
  if (cacheReadTokens !== undefined) usage.cacheReadTokens = cacheReadTokens;
  const cacheWriteTokens = toFiniteNumber(record["cacheWriteTokens"]);
  if (cacheWriteTokens !== undefined) usage.cacheWriteTokens = cacheWriteTokens;
  const reasoningTokens = toFiniteNumber(record["reasoningTokens"]);
  if (reasoningTokens !== undefined) usage.reasoningTokens = reasoningTokens;
  return usage;
}
