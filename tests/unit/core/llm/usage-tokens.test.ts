import "reflect-metadata";
import { parseOpenAiFrame } from "../../../../src/backend/core/llm/stream";
import { type LlmUsage } from "../../../../src/backend/core/llm/interfaces";
import { pressureFromUsage } from "../../../../src/shared/session/projections/tokens";
import { describe, it, expect } from "vitest";

/** The usage kept after a stream that reports these `usage` objects, one for each frame. */
function usageOf(...frames: Array<Record<string, unknown>>): LlmUsage {
  const state: Parameters<typeof parseOpenAiFrame>[1] = {
    text: "",
    reasoning: "",
    toolCalls: new Map(),
    usage: { inputTokens: 0, outputTokens: 0 },
    finishReason: "stop",
    logprobs: [],
    settled: false,
  };
  for (const usage of frames) {
    parseOpenAiFrame(JSON.stringify({ choices: [], usage }), state);
  }
  return state.usage;
}

describe("tokens of an openai-completions answer", () => {
  it("C1 separates the cached tokens from the prompt", () => {
    const hit = { prompt_tokens: 1000, prompt_cache_hit_tokens: 800 };
    expect(usageOf(hit)).toMatchObject({ inputTokens: 200, cacheReadTokens: 800 });

    const hitAndMiss = usageOf({ ...hit, prompt_cache_miss_tokens: 200 });
    expect(hitAndMiss).toMatchObject({ inputTokens: 200, cacheReadTokens: 800 });
    expect(hitAndMiss.cacheWriteTokens).toBeUndefined();

    const none = usageOf({ prompt_tokens: 1000 });
    expect(none.inputTokens).toBe(1000);
    expect(none.cacheReadTokens).toBeUndefined();
  });

  it("C1 subtracts once when every frame repeats the usage", () => {
    const frame = { prompt_tokens: 1000, prompt_cache_hit_tokens: 800 };
    expect(usageOf(frame, frame)).toMatchObject({ inputTokens: 200, cacheReadTokens: 800 });
    // A later prompt without the cache fields is the whole prompt again.
    expect(pressureFromUsage(usageOf(frame, { prompt_tokens: 1000 }))).toBe(1000);
    // A frame without a prompt changes nothing of it.
    expect(usageOf(frame, { completion_tokens: 5 })).toMatchObject({
      inputTokens: 200,
      cacheReadTokens: 800,
      outputTokens: 5,
    });
  });

  it("C1 reads the cache of prompt_tokens_details, and what was written to it", () => {
    expect(
      usageOf({
        prompt_tokens: 1000,
        prompt_tokens_details: { cached_tokens: 300 },
        cache_creation_input_tokens: 100,
      })
    ).toMatchObject({ inputTokens: 600, cacheReadTokens: 300, cacheWriteTokens: 100 });
  });

  it("C1 keeps the parts of an answer that already sends them apart", () => {
    // What the SDK client of the providers plugin sends for the other three formats.
    expect(
      usageOf({
        prompt_tokens: 200,
        completion_tokens: 10,
        total_tokens: 1110,
        cache_read_input_tokens: 800,
        cache_creation_input_tokens: 100,
      })
    ).toMatchObject({ inputTokens: 200, cacheReadTokens: 800, cacheWriteTokens: 100 });
  });

  it("C1 takes a cache write out of a prompt that names no cache read", () => {
    expect(
      usageOf({
        prompt_tokens: 1000,
        cache_creation_input_tokens: 100,
      })
    ).toMatchObject({ inputTokens: 900, cacheWriteTokens: 100 });
  });

  it("C1 never gives a negative input", () => {
    expect(usageOf({ prompt_tokens: 10, prompt_cache_hit_tokens: 40 }).inputTokens).toBe(0);
  });
});
