/**
 * @module harness-providers/backend/llm/sdk-client
 * @description The client of the protocols served by the AI SDK packages.
 * @summary One `LlmClient` over a language model of the SDK. It takes the harness request and
 * yields the frames `BaseLlmService.stream` already reads. The package of a protocol is
 * imported when a provider of that protocol is first used. It calls `doStream` directly, so
 * there is no retry, tool loop or telemetry in between.
 */
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from "@ai-sdk/provider";
import type {
  LlmClient,
  LlmClientStreamOptions,
  LlmCore,
  LlmRequest,
  LlmServiceConfig,
} from "@decaf-ts/harness/llm";
import { anthropicKeyHeaders, providerApiBase } from "../../shared/address";
import type { ProviderProtocol } from "../../shared/models/CustomProvider";
import { buildPrompt, toolOptions } from "./prompt";
import { mergeMetadata, partsToKeep, type ProviderReplay, type ReplayPart } from "./replay";

/** A protocol served by an AI SDK package. */
export type SdkProtocol = Exclude<ProviderProtocol, "openai-completions">;

interface ModelSettings {
  baseURL: string;
  apiKey: string;
  fetch: typeof fetch;
}

/** The package of each protocol, loaded on first use. */
const FACTORIES: Record<SdkProtocol, (model: string, settings: ModelSettings) => Promise<LanguageModelV4>> = {
  "openai-responses": async (model, settings) =>
    (await import("@ai-sdk/openai")).createOpenAI(settings).responses(model),
  "anthropic-messages": async (model, settings) =>
    (await import("@ai-sdk/anthropic")).createAnthropic(settings)(model),
  "google-generative-ai": async (model, settings) =>
    (await import("@ai-sdk/google")).createGoogle(settings)(model),
};

/**
 * Anthropic model ids the SDK turns thinking on by budget for: the ids of no Claude, and Claude
 * up to 4.5.
 */
// ponytail: mirrors the SDK's own table, which it does not export; check it when the package moves
const BUDGET_THINKING = /^(?!.*claude-)|claude-(?:3|(?:opus|sonnet|haiku)-4(?:-[015])?(?:-\d{8})?(?![-.]?\d))/;

/** Output limit of an Anthropic request for a model that is no Claude, when nobody gave one. */
const ANTHROPIC_OUTPUT_TOKENS = 32_000;

/**
 * The limit to send when neither the caller nor the row gives one. Anthropic requires one, and
 * the SDK uses 4096 for a model that is no Claude, which cuts its answers with no notice. No
 * more than half of a known context window is asked, so that the prompt still fits. A gateway
 * with a lower limit answers an error, which is shown.
 */
function defaultOutput(protocol: SdkProtocol, model: string, contextWindow?: number): number | undefined {
  if (protocol !== "anthropic-messages" || model.includes("claude-")) return undefined;
  return contextWindow === undefined
    ? ANTHROPIC_OUTPUT_TOKENS
    : Math.min(ANTHROPIC_OUTPUT_TOKENS, Math.floor(contextWindow / 2));
}

/** The levels each protocol takes as its own option; any other sends nothing. */
const LEVELS: Record<SdkProtocol, readonly string[]> = {
  "openai-responses": ["none", "minimal", "low", "medium", "high", "xhigh", "max"],
  "anthropic-messages": ["low", "medium", "high", "xhigh", "max"],
  "google-generative-ai": ["minimal", "low", "medium", "high", "xhigh"],
};

/**
 * Whether a Google model takes frequency and presence penalties. The installed
 * SDK drops them for Gemini 2.5 on the Gemini API, where only Vertex AI accepts them.
 */
// ponytail: mirrors the SDK's own model rule, which it does not export; update when the package moves
export function googleModelTakesPenalties(model: string): boolean {
  return !/(^|[/.])gemini-2\.5(?:[.-]|$)/i.test(model);
}

/** Parameters an AI SDK protocol takes, by the names of `LlmRequest`. */
export function sdkSupportedParameters(protocol: SdkProtocol, model: string): string[] {
  if (protocol === "openai-responses" || protocol === "anthropic-messages") {
    return ["responseFormat", "webSearch"];
  }
  return [
    "responseFormat",
    "webSearch",
    "seed",
    ...(googleModelTakesPenalties(model) ? ["frequencyPenalty", "presencePenalty"] : []),
  ];
}

/** The request parameters as the call options of the SDK, leaving out those the protocol does not take. */
function parameterOptions(
  protocol: SdkProtocol,
  request: LlmRequest,
  model: string
): Partial<LanguageModelV4CallOptions> {
  const takes = sdkSupportedParameters(protocol, model);
  const options: Partial<LanguageModelV4CallOptions> = {};
  if (request.responseFormat === "json" && takes.includes("responseFormat")) {
    options.responseFormat =
      protocol === "anthropic-messages"
        ? { type: "json", schema: { type: "object", additionalProperties: true } }
        : { type: "json" };
  }
  if (request.seed !== undefined && takes.includes("seed")) options.seed = request.seed;
  if (request.frequencyPenalty !== undefined && takes.includes("frequencyPenalty")) {
    options.frequencyPenalty = request.frequencyPenalty;
  }
  if (request.presencePenalty !== undefined && takes.includes("presencePenalty")) {
    options.presencePenalty = request.presencePenalty;
  }
  return options;
}

/** The provider web search tool a protocol uses for `request.webSearch`. */
async function webSearchTools(
  protocol: SdkProtocol,
  request: LlmRequest
): Promise<NonNullable<LanguageModelV4CallOptions["tools"]>> {
  const search = request.webSearch;
  if (!search) return [];
  if (protocol === "openai-responses") {
    const { openai } = await import("@ai-sdk/openai");
    return [
      openai.tools.webSearch(
        search.contextSize ? { searchContextSize: search.contextSize } : {}
      ) as never,
    ];
  }
  if (protocol === "anthropic-messages") {
    const { anthropic } = await import("@ai-sdk/anthropic");
    return [anthropic.tools.webSearch_20250305() as never];
  }
  const { google } = await import("@ai-sdk/google");
  return [google.tools.googleSearch({}) as never];
}

const own = <T>(map: Record<string, T> | undefined, key: string): T | undefined =>
  map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** The typed fields into the built body: objects are merged, any other value is replaced. */
function merged(body: Record<string, unknown>, typed: Record<string, unknown>): Record<string, unknown> {
  return {
    ...body,
    ...Object.fromEntries(
      Object.entries(typed).map(([key, value]) => {
        const built = Object.prototype.hasOwnProperty.call(body, key) ? body[key] : undefined;
        return [key, isObject(built) && isObject(value) ? merged(built, value) : value];
      })
    ),
  };
}

/** The reasoning of a request: options of the SDK, or body fields the model maps the level to. */
function reasoningOf(
  protocol: SdkProtocol,
  config: LlmServiceConfig,
  request: LlmRequest,
  model: string
): { options: Partial<LanguageModelV4CallOptions>; body?: Record<string, unknown> } {
  const settings = own(config.modelSettings, model);
  const effort = request.reasoning?.effort;
  const takes = !!effort && !!settings?.efforts?.includes(effort);
  const body = takes ? own(settings?.reasoningParameters, effort) : undefined;
  const level = takes && !body && LEVELS[protocol].includes(effort) ? effort : undefined;
  if (protocol === "openai-responses") {
    return {
      body,
      options: {
        providerOptions: {
          openai: {
            store: false,
            systemMessageMode: "system",
            // A model the SDK does not know still reasons when the row says it has levels.
            ...(settings?.efforts?.length ? { forceReasoning: true } : {}),
            ...(level ? { reasoningEffort: level } : {}),
          },
        },
      },
    };
  }
  return {
    body,
    options: {
      ...(level ? { reasoning: level as LanguageModelV4CallOptions["reasoning"] } : {}),
      ...(level && protocol === "google-generative-ai"
        ? { providerOptions: { google: { thinkingConfig: { includeThoughts: true } } } }
        : {}),
    },
  };
}

/**
 * The fast service tier of a request, by the name each protocol uses: the
 * Responses body `service_tier`, the Anthropic Messages `speed` option (the
 * SDK adds the `fast-mode-2026-02-01` beta header), and the Gemini
 * `serviceTier` body field. Nothing is sent unless `request.fastMode` is true.
 */
function fastOf(
  protocol: SdkProtocol,
  request: LlmRequest
): { options: Partial<LanguageModelV4CallOptions>; body?: Record<string, unknown> } {
  if (request.fastMode !== true) return { options: {} };
  if (protocol === "openai-responses") {
    return { options: {}, body: { service_tier: "priority" } };
  }
  if (protocol === "anthropic-messages") {
    return { options: { providerOptions: { anthropic: { speed: "fast" } } } };
  }
  return { options: { providerOptions: { google: { serviceTier: "priority" } } } };
}

/** Merge two provider-option maps, merging one level inside each namespace. */
function mergeProviderOptions(
  first: LanguageModelV4CallOptions["providerOptions"],
  second: LanguageModelV4CallOptions["providerOptions"]
): LanguageModelV4CallOptions["providerOptions"] {
  if (!first) return second;
  if (!second) return first;
  const out: Record<string, unknown> = { ...first };
  for (const [namespace, value] of Object.entries(second)) {
    const built = out[namespace];
    out[namespace] = isObject(built) && isObject(value) ? { ...built, ...value } : value;
  }
  return out as LanguageModelV4CallOptions["providerOptions"];
}

/** The service tier the provider reported on its finish metadata, if any. */
function servedTier(metadata: unknown): string | undefined {
  if (!isObject(metadata)) return undefined;
  for (const value of Object.values(metadata)) {
    if (isObject(value) && typeof value["serviceTier"] === "string" && value["serviceTier"].length > 0) {
      return value["serviceTier"];
    }
  }
  return undefined;
}

/** The wire names of the finish reasons the service reads. */
const FINISH: Record<string, string> = {
  stop: "stop",
  length: "length",
  "tool-calls": "tool_calls",
  "content-filter": "content_filter",
};

/**
 * @description The usage frame of an answer
 * @summary The buckets do not overlap, as the token totals of the harness expect: the input is
 * what was not read from or written to the cache, and the total counts each token once.
 */
function usageFrame(usage: LanguageModelV4Usage): Record<string, unknown> {
  const { total, noCache, cacheRead, cacheWrite } = usage.inputTokens;
  const input = noCache ?? (total ?? 0) - (cacheRead ?? 0) - (cacheWrite ?? 0);
  const output = usage.outputTokens.total ?? 0;
  return {
    prompt_tokens: input,
    completion_tokens: output,
    total_tokens: (total ?? input) + output,
    cache_read_input_tokens: cacheRead,
    cache_creation_input_tokens: cacheWrite,
    completion_tokens_details: { reasoning_tokens: usage.outputTokens.reasoning },
  };
}

const frame = (delta: Record<string, unknown>): string => JSON.stringify({ choices: [{ delta }] });

/**
 * @description `LlmClient` over a language model of the AI SDK
 * @summary The key is always given to the SDK, which would otherwise read one from the
 * environment: without a key nothing is loaded or sent. It goes only to the address of the
 * provider, and a redirect is refused, since `fetch` would carry the `x-api-key` headers to
 * another host. A failure keeps the status and a short cause without the key; the SDK error,
 * which holds the request, is never passed on.
 * @class SdkClient
 * @category Providers
 */
export class SdkClient implements LlmClient {
  readonly emitsReplay = true;

  constructor(
    private readonly protocol: SdkProtocol,
    private readonly config: LlmServiceConfig,
    private readonly core: LlmCore
  ) {}

  get provider(): string {
    return this.config.provider;
  }

  private failure(error: unknown, apiKey: string): Error {
    if (error instanceof this.core.LlmServiceError) return error;
    const known = (error ?? {}) as Record<string, any>;
    const status = typeof known["statusCode"] === "number" ? known["statusCode"] : undefined;
    const detail = String(
      known["responseBody"] || known["message"] || known["error"]?.message || known["type"] || error
    )
      .split(apiKey)
      .join("[redacted]")
      .replace(/\s+/g, " ")
      .slice(0, 500);
    return new this.core.LlmServiceError(
      status
        ? `LLM request failed with status ${status}${detail ? `: ${detail}` : ""}`
        : `LLM provider error: ${detail}`
    );
  }

  private send(body?: Record<string, unknown>): typeof fetch {
    const transport = this.config.fetch ?? fetch;
    return (async (input: any, init: RequestInit = {}) =>
      transport(input, {
        ...init,
        redirect: "error",
        ...(body && typeof init.body === "string"
          ? { body: JSON.stringify(merged(JSON.parse(init.body), body)) }
          : {}),
      })) as typeof fetch;
  }

  async *stream(
    body: Record<string, unknown>,
    options: LlmClientStreamOptions = {}
  ): AsyncIterable<string> {
    const request = body["request"] as LlmRequest;
    const provider = this.config.provider;
    if (request.fim) {
      throw new this.core.LlmServiceError(
        `Fill-in-the-middle is not available with the "${this.protocol}" API format of "${provider}"`
      );
    }
    const apiKey = (options.apiKey ?? this.config.apiKey)?.trim();
    if (!apiKey) {
      throw new this.core.LlmServiceError(`LLM API key is not configured for "${provider}"`);
    }
    if (/\s/.test(apiKey)) {
      throw new this.core.LlmServiceError(
        `The LLM API key of "${provider}" is invalid: it has white space inside`
      );
    }
    const model = request.model ?? this.config.model;
    const route = { providerId: provider, format: this.protocol, model };
    const reasoning = reasoningOf(this.protocol, this.config, request, model);
    const fast = fastOf(this.protocol, request);
    const requestBody = { ...(reasoning.body ?? {}), ...(fast.body ?? {}) };
    const providerOptions = mergeProviderOptions(
      reasoning.options.providerOptions,
      fast.options.providerOptions
    );
    const budgetThinking =
      (reasoning.body?.["thinking"] as { type?: unknown } | undefined)?.type === "enabled" ||
      (!!reasoning.options.reasoning && BUDGET_THINKING.test(model));
    const { prompt, prefix } = buildPrompt(request, route, budgetThinking);
    const settings = own(this.config.modelSettings, model);
    const declared = settings?.maxTokens;
    const asked = request.maxTokens;
    const maxOutputTokens =
      asked !== undefined && declared !== undefined
        ? Math.min(asked, declared)
        : asked ?? declared ?? defaultOutput(this.protocol, model, settings?.contextWindow);

    const controller = new AbortController();
    const timeout = this.config.timeoutMs
      ? setTimeout(() => controller.abort("LLM request timed out"), this.config.timeoutMs)
      : undefined;
    const signal = options.signal
      ? AbortSignal.any([options.signal, controller.signal])
      : controller.signal;
    let reader: ReadableStreamDefaultReader<LanguageModelV4StreamPart> | undefined;
    try {
      const languageModel = await FACTORIES[this.protocol](model, {
        baseURL: providerApiBase(this.protocol, this.config.baseUrl),
        apiKey,
        fetch: this.send(Object.keys(requestBody).length ? requestBody : undefined),
      });
      const toolsAndChoice = toolOptions(request);
      const tools = [
        ...(toolsAndChoice.tools ?? []),
        ...(await webSearchTools(this.protocol, request)),
      ];
      const parameters = parameterOptions(this.protocol, request, model);
      const { stream } = await languageModel.doStream({
        prompt,
        ...(tools.length ? { tools } : {}),
        ...(toolsAndChoice.toolChoice ? { toolChoice: toolsAndChoice.toolChoice } : {}),
        ...reasoning.options,
        ...(providerOptions ? { providerOptions } : {}),
        ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
        ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
        ...(request.topP !== undefined ? { topP: request.topP } : {}),
        ...parameters,
        ...(request.stop !== undefined ? { stopSequences: [request.stop].flat() } : {}),
        headers: {
          ...this.config.headers,
          ...options.headers,
          ...(this.protocol === "anthropic-messages"
            ? anthropicKeyHeaders(this.config.baseUrl, apiKey)
            : {}),
        },
        abortSignal: signal,
      });
      reader = stream.getReader();
      yield* this.frames(reader, { providerId: provider, format: this.protocol, model, prefix });
    } catch (error: unknown) {
      throw this.failure(error, apiKey);
    } finally {
      if (timeout) clearTimeout(timeout);
      void reader?.cancel().catch(() => undefined);
    }
  }

  /** The SDK stream as chat completion frames, then what to keep of the answer. */
  private async *frames(
    reader: ReadableStreamDefaultReader<LanguageModelV4StreamPart>,
    answer: Omit<ProviderReplay, "parts">
  ): AsyncIterable<string> {
    const parts: ReplayPart[] = [];
    const blocks = new Map<string, ReplayPart>();
    const calls = new Map<string, { index: number; wrote: boolean }>();
    const block = (type: ReplayPart["type"], id: string): ReplayPart => {
      const key = `${type}:${id}`;
      let held = blocks.get(key);
      if (!held) {
        held = type === "tool-call" ? { type, toolCallId: id } : { type, text: "" };
        blocks.set(key, held);
        parts.push(held);
      }
      return held;
    };
    const note = (held: ReplayPart, part: { providerMetadata?: any }): void => {
      held.meta = mergeMetadata(held.meta, part.providerMetadata);
    };
    const call = (id: string, name: string): { index: number; wrote: boolean; start?: string } => {
      const known = calls.get(id);
      if (known) return known;
      const state = { index: calls.size, wrote: false };
      calls.set(id, state);
      return {
        ...state,
        start: frame({
          tool_calls: [{ index: state.index, id, function: { name, arguments: "" } }],
        }),
      };
    };
    const argumentsFrame = (index: number, text: string): string =>
      frame({ tool_calls: [{ index, function: { arguments: text } }] });

    // Arguments that came whole with no delta: the SDK gives `{}` also for a call the token
    // limit cut before its first one, so they wait for the finish reason.
    const whole: string[] = [];
    let finished = false;
    for (;;) {
      const { done, value: part } = await reader.read();
      if (done) break;
      switch (part.type) {
        case "text-start":
        case "text-end":
          note(block("text", part.id), part);
          break;
        case "reasoning-start":
        case "reasoning-end":
          note(block("reasoning", part.id), part);
          break;
        case "text-delta":
        case "reasoning-delta": {
          const type = part.type === "text-delta" ? "text" : "reasoning";
          const held = block(type, part.id);
          held.text += part.delta;
          note(held, part);
          if (part.delta) {
            yield frame(type === "text" ? { content: part.delta } : { reasoning_content: part.delta });
          }
          break;
        }
        case "tool-input-start": {
          if (part.providerExecuted) break;
          const { start } = call(part.id, part.toolName);
          note(block("tool-call", part.id), part);
          if (start) yield start;
          break;
        }
        case "tool-input-delta": {
          const state = calls.get(part.id);
          if (!state) break;
          note(block("tool-call", part.id), part);
          if (part.delta) {
            state.wrote = true;
            yield argumentsFrame(state.index, part.delta);
          }
          break;
        }
        case "tool-call": {
          if (part.providerExecuted) break;
          const { start, index } = call(part.toolCallId, part.toolName);
          note(block("tool-call", part.toolCallId), part);
          if (start) yield start;
          const state = calls.get(part.toolCallId) as { wrote: boolean };
          if (!state.wrote) {
            state.wrote = true;
            whole.push(argumentsFrame(index, part.input));
          }
          break;
        }
        case "error":
          throw part.error;
        case "finish": {
          // what the SDK says of a stream that ended with no finish of its own
          const { unified, raw } = part.finishReason;
          if (raw === undefined && (unified === "interrupted" || unified === "other")) break;
          finished = true;
          if (part.finishReason.unified !== "length") yield* whole;
          const tier = servedTier(part.providerMetadata);
          yield JSON.stringify({
            choices: [{ delta: {}, finish_reason: FINISH[part.finishReason.unified] ?? "error" }],
            usage: usageFrame(part.usage),
            ...(tier ? { service_tier: tier } : {}),
          });
          break;
        }
      }
    }
    if (!finished) {
      throw new this.core.LlmServiceError("LLM provider closed the stream before it finished");
    }
    const kept = partsToKeep(answer.format, parts);
    if (kept) yield JSON.stringify({ provider_replay: { ...answer, parts: kept } });
    yield "[DONE]";
  }
}
