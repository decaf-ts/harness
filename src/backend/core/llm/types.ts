import type { LlmLogprob, LlmToolCall, LlmUsage } from "./interfaces";

/**
 * @description Supported LLM provider identifiers
 * @summary Selects the provider implementation behind {@link BaseLlmService}.
 * `mock` is the deterministic offline provider and `custom` the one configured
 * only through `HARNESS__LLM__*`; every other id names a registered provider.
 * @typedef LlmProvider
 * @category Llm
 */
export type BuiltinLlmProvider = "custom" | "mock";

export type LlmProvider = BuiltinLlmProvider | (string & {});

/**
 * @description Normalized reason a completion stopped
 * @summary Provider finish reasons are mapped onto this closed vocabulary: the
 * wire values `stop`, `tool_calls`/`tool-calls`, `length` (as `max-tokens`),
 * and `content_filter` (as `content-filter`) are recognized, while any other
 * value becomes `error`. `max-steps` is set by the agent loop when its step
 * limit ends the turn, distinct from a provider token-limit completion.
 * `aborted` is reserved for callers that classify aborted requests; this
 * module throws instead of returning it.
 * @typedef LlmFinishReason
 * @category Llm
 */
export type LlmFinishReason =
  | "stop"
  | "tool-calls"
  | "max-tokens"
  | "max-steps"
  | "content-filter"
  | "aborted"
  | "error";

/**
 * @description Incremental output emitted while a completion streams
 * @summary A discriminated union on `type`:
 * - `text-delta`/`reasoning-delta` carry a fragment of visible/reasoning text.
 * - `tool-call-delta` carries a fragment of a tool call at `index`; `id` and
 *   `name` appear once known and `argumentsDelta` is the raw string fragment.
 * - `tool-call` is the completed call, emitted once at finalization.
 * - `logprob` is one scored token; `index` is its 1-based position.
 * - `usage` is the accumulated token accounting.
 * - `finish` is the normalized stop reason.
 * @typedef LlmStreamChunk
 * @category Llm
 */
export type LlmStreamChunk =
  | { type: "text-delta"; text: string }
  | { type: "reasoning-delta"; text: string }
  | {
      type: "tool-call-delta";
      index: number;
      id?: string;
      name?: string;
      argumentsDelta: string;
    }
  | { type: "tool-call"; index: number; call: LlmToolCall }
  | { type: "logprob"; index: number; logprob: LlmLogprob }
  | { type: "usage"; usage: LlmUsage }
  | { type: "finish"; reason: LlmFinishReason };

/**
 * @description Callback invoked for every streamed chunk
 * @summary {@link BaseLlmService.stream} awaits the handler before delivering
 * the next chunk, so slow handlers apply backpressure to the provider stream.
 * Returning a promise is supported; a rejection aborts the stream.
 * @typedef LlmChunkHandler
 * @category Llm
 */
export type LlmChunkHandler = (
  chunk: LlmStreamChunk
) => void | Promise<void>;
