import { LlmServiceError } from "../../../shared/errors";
import {
  PROVIDER_REPLAY_FIELD,
  type LlmMessage,
} from "../../../shared/session/models";
import type {
  LlmLogprob,
  LlmResponse,
  LlmToolCall,
  LlmUsage,
} from "./interfaces";
import type { LlmFinishReason, LlmStreamChunk } from "./types";

interface ToolCallAccumulator {
  id: string;
  name: string;
  arguments: string;
}

interface OpenAiStreamState {
  text: string;
  reasoning: string;
  toolCalls: Map<number, ToolCallAccumulator>;
  usage: LlmUsage;
  finishReason: LlmFinishReason;
  logprobs: LlmLogprob[];
  model?: string;
  replay?: unknown;
  settled: boolean;
}

export function createStreamState(model?: string): OpenAiStreamState {
  return {
    text: "",
    reasoning: "",
    toolCalls: new Map(),
    usage: { inputTokens: 0, outputTokens: 0 },
    finishReason: "stop",
    logprobs: [],
    model,
    settled: false,
  };
}

function mapFinishReason(reason: unknown): LlmFinishReason | undefined {
  switch (reason) {
    case "stop":
      return "stop";
    case "tool_calls":
    case "tool-calls":
      return "tool-calls";
    case "length":
      return "max-tokens";
    case "content_filter":
      return "content-filter";
    case undefined:
    case null:
      return undefined;
    default:
      return "error";
  }
}

/**
 * Keep the usage of one frame in parts that do not overlap: `inputTokens` is what was neither read
 * from nor written to the cache. `prompt_cache_hit_tokens` and `cached_tokens` are part of
 * `prompt_tokens`, so they are taken out of it; an answer that has only the
 * `cache_*_input_tokens` names already sends the parts apart, except a write-only frame whose
 * `cache_creation_input_tokens` is still inside the prompt and is taken out. `prompt_cache_miss_tokens`
 * is the rest of the prompt, not a cache write. Everything comes from the frame, never from the saved
 * state, so a repeated usage is not subtracted twice.
 */
function updateUsage(state: OpenAiStreamState, raw: unknown): void {
  if (!raw || typeof raw !== "object") return;
  const usage = raw as Record<string, any>;
  const toNumber = (value: unknown): number | undefined =>
    typeof value === "number" && Number.isFinite(value) ? value : undefined;
  const prompt = toNumber(usage.prompt_tokens);
  const cached =
    toNumber(usage.prompt_cache_hit_tokens) ??
    toNumber(usage.prompt_tokens_details?.cached_tokens);
  const rawRead = toNumber(usage.cache_read_input_tokens);
  const read = cached ?? rawRead;
  const write = toNumber(usage.cache_creation_input_tokens);
  if (prompt !== undefined) {
    const apart = cached === undefined && rawRead !== undefined;
    state.usage.inputTokens =
      cached !== undefined
        ? Math.max(0, prompt - cached - (write ?? 0))
        : apart
          ? prompt
          : Math.max(0, prompt - (write ?? 0));
    state.usage.cacheReadTokens = read;
    state.usage.cacheWriteTokens = write;
  } else {
    state.usage.cacheReadTokens = read ?? state.usage.cacheReadTokens;
    state.usage.cacheWriteTokens = write ?? state.usage.cacheWriteTokens;
  }
  state.usage.outputTokens =
    toNumber(usage.completion_tokens) ?? state.usage.outputTokens;
  state.usage.totalTokens =
    toNumber(usage.total_tokens) ?? state.usage.totalTokens;
  state.usage.reasoningTokens =
    toNumber(usage.completion_tokens_details?.reasoning_tokens) ??
    state.usage.reasoningTokens;
  if (typeof usage.service_tier === "string" && usage.service_tier.length > 0) {
    state.usage.serviceTier = usage.service_tier;
  }
}

function parseLogprobs(state: OpenAiStreamState, raw: unknown): LlmStreamChunk[] {
  if (!Array.isArray(raw)) return [];
  const chunks: LlmStreamChunk[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, any>;
    if (typeof record.token !== "string") continue;
    const logprob: LlmLogprob = {
      token: record.token,
      logprob:
        typeof record.logprob === "number" ? record.logprob : 0,
      topLogprobs: Array.isArray(record.top_logprobs)
        ? record.top_logprobs
            .filter(
              (top: any) =>
                top && typeof top.token === "string" &&
                typeof top.logprob === "number"
            )
            .map((top: any) => ({
              token: top.token as string,
              logprob: top.logprob as number,
            }))
        : undefined,
    };
    state.logprobs.push(logprob);
    chunks.push({ type: "logprob", index: state.logprobs.length, logprob });
  }
  return chunks;
}

/**
 * @description Parse one Server-Sent Event data frame into stream chunks
 * @summary Accepts the raw `data:` payload (a JSON string), not the whole SSE
 * record. Empty frames and the literal `[DONE]` produce no chunks. As a side
 * effect it mutates the supplied stream state: appends text and reasoning,
 * accumulates tool calls by `index`, records the provider `model`, updates
 * usage counters, appends logprobs, and updates the finish reason. Tool-call
 * `arguments` are concatenated from fragments, and logprob `index` values are
 * 1-based positions in the collected logprob array.
 * @param {string} frame - the raw SSE data payload.
 * @param {Object} state - the mutable stream accumulator created internally by
 * `createStreamState` (text, reasoning, toolCalls, usage, finishReason,
 * logprobs, model, settled).
 * @returns {Array<LlmStreamChunk>} the chunks produced by this frame, in order.
 * @throws {LlmServiceError} when the frame is not valid JSON or the provider
 * reports an `error` object/string.
 * @function parseOpenAiFrame
 * @category Llm
 */
export function parseOpenAiFrame(
  frame: string,
  state: OpenAiStreamState
): LlmStreamChunk[] {
  if (!frame || frame === "[DONE]") return [];
  let payload: Record<string, any>;
  try {
    payload = JSON.parse(frame) as Record<string, any>;
  } catch {
    throw new LlmServiceError("LLM provider returned an invalid JSON frame");
  }
  if (payload.error) {
    const detail =
      typeof payload.error === "string"
        ? payload.error
        : payload.error.message ?? JSON.stringify(payload.error);
    throw new LlmServiceError(`LLM provider error: ${detail}`);
  }
  if (typeof payload.model === "string") state.model = payload.model;
  if (typeof payload.service_tier === "string" && payload.service_tier.length > 0) {
    state.usage.serviceTier = payload.service_tier;
  }
  if (payload.provider_replay !== undefined) state.replay = payload.provider_replay;
  updateUsage(state, payload.usage);

  const chunks: LlmStreamChunk[] = [];
  const choices = Array.isArray(payload.choices) ? payload.choices : [];
  for (const choice of choices) {
    if (!choice || typeof choice !== "object") continue;
    const record = choice as Record<string, any>;
    const delta = record.delta ?? {};
    if (typeof record.text === "string" && record.text.length > 0) {
      state.text += record.text;
      chunks.push({ type: "text-delta", text: record.text });
    }
    if (
      typeof delta.reasoning_content === "string" &&
      delta.reasoning_content.length > 0
    ) {
      state.reasoning += delta.reasoning_content;
      chunks.push({
        type: "reasoning-delta",
        text: delta.reasoning_content,
      });
    }
    if (
      typeof delta.reasoning === "string" &&
      delta.reasoning.length > 0
    ) {
      state.reasoning += delta.reasoning;
      chunks.push({ type: "reasoning-delta", text: delta.reasoning });
    }
    if (typeof delta.content === "string" && delta.content.length > 0) {
      state.text += delta.content;
      chunks.push({ type: "text-delta", text: delta.content });
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const rawCall of delta.tool_calls) {
        if (!rawCall || typeof rawCall !== "object") continue;
        const index =
          typeof rawCall.index === "number" ? rawCall.index : 0;
        const accumulator =
          state.toolCalls.get(index) ??
          { id: "", name: "", arguments: "" };
        if (typeof rawCall.id === "string" && rawCall.id.length > 0) {
          accumulator.id = rawCall.id;
        }
        const fn = rawCall.function ?? {};
        if (typeof fn.name === "string" && fn.name.length > 0) {
          accumulator.name = fn.name;
        }
        const argumentsDelta =
          typeof fn.arguments === "string" ? fn.arguments : "";
        accumulator.arguments += argumentsDelta;
        state.toolCalls.set(index, accumulator);
        chunks.push({
          type: "tool-call-delta",
          index,
          id: accumulator.id || undefined,
          name: accumulator.name || undefined,
          argumentsDelta,
        });
      }
    }
    const logprobChunks = parseLogprobs(
      state,
      record.logprobs?.content
    );
    chunks.push(...logprobChunks);
    const mapped = mapFinishReason(record.finish_reason);
    if (mapped) state.finishReason = mapped;
  }
  return chunks;
}

/**
 * @description Emit the terminal chunks for a finished stream
 * @summary Idempotent: it returns an empty array when the state is already
 * settled, otherwise marks it settled. In ascending index order it emits one
 * `tool-call` chunk per accumulated call (using `call_{index}` when the
 * provider supplied no id), promotes a `stop` finish reason to `tool-calls`
 * when tool calls were collected, then emits the `usage` and `finish` chunks.
 * @param {Object} state - the mutable stream accumulator created internally by
 * `createStreamState`.
 * @returns {Array<LlmStreamChunk>} the terminal chunks, or an empty array on a
 * repeat call.
 * @function finalizeOpenAiStream
 * @category Llm
 */
export function finalizeOpenAiStream(
  state: OpenAiStreamState
): LlmStreamChunk[] {
  if (state.settled) return [];
  state.settled = true;
  const chunks: LlmStreamChunk[] = [];
  for (const [index, accumulator] of [...state.toolCalls.entries()].sort(
    ([left], [right]) => left - right
  )) {
    chunks.push({
      type: "tool-call",
      index,
      call: {
        id: accumulator.id || `call_${index}`,
        name: accumulator.name,
        arguments: accumulator.arguments,
      },
    });
  }
  if (state.toolCalls.size > 0 && state.finishReason === "stop") {
    state.finishReason = "tool-calls";
  }
  chunks.push({ type: "usage", usage: { ...state.usage } });
  chunks.push({ type: "finish", reason: state.finishReason });
  return chunks;
}

/**
 * @description Project the accumulated stream state into an {@link LlmResponse}
 * @summary Builds the assistant {@link LlmMessage} with a generated
 * `assistant-{timestamp}-{random}` id, the accumulated text as `content`, and
 * adds `reasoningContent` and `toolCalls` only when they were collected. Tool
 * calls are ordered by index and fall back to `call_{index}` ids. Usage and
 * logprobs are shallow copies, so later state mutations do not affect the
 * returned response.
 * @param {Object} state - the mutable stream accumulator created internally by
 * `createStreamState`.
 * @returns {LlmResponse} the completion result; it does not throw.
 * @function responseFromStream
 * @category Llm
 */
export function responseFromStream(
  state: OpenAiStreamState
): LlmResponse {
  const toolCalls: LlmToolCall[] = [...state.toolCalls.entries()]
    .sort(([left], [right]) => left - right)
    .map(([index, accumulator]) => ({
      id: accumulator.id || `call_${index}`,
      name: accumulator.name,
      arguments: accumulator.arguments,
    }));
  const message: LlmMessage = {
    id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    role: "assistant",
    content: state.text,
    ...(state.reasoning ? { reasoningContent: state.reasoning } : {}),
    ...(toolCalls.length > 0 ? { toolCalls } : {}),
    ...(state.replay !== undefined ? { [PROVIDER_REPLAY_FIELD]: state.replay } : {}),
  };
  return {
    message,
    usage: { ...state.usage },
    finishReason: state.finishReason,
    logprobs: [...state.logprobs],
    ...(state.model ? { model: state.model } : {}),
  };
}

export async function* parseSseBody(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary >= 0) {
        const rawEvent = buffer.slice(0, boundary);
        buffer = buffer.slice(
          boundary + (buffer[boundary] === "\r" ? 4 : 2)
        );
        const data = rawEvent
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (data.length > 0) yield data;
        boundary = buffer.search(/\r?\n\r?\n/);
      }
    }
    buffer += decoder.decode();
    const tail = buffer.trim();
    if (tail.length > 0) {
      const data = tail
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (data.length > 0) yield data;
    }
  } finally {
    reader.releaseLock();
  }
}
