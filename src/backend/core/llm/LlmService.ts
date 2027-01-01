import "reflect-metadata";
import {
  ClientBasedService,
  Context,
  service,
  type ContextualArgs,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { Environment } from "@decaf-ts/logging";
import {
  PROVIDER_REPLAY_FIELD,
  type LlmMessage,
  type LlmRole,
} from "../../../shared/session/models";
import { EventBus } from "../events/EventBus";
import { LlmServiceError } from "../../../shared/errors";
import {
  containsCredentialReference,
  getDefaultLlmCredentialResolver,
  LlmCredentialError,
  type LlmCredentialResolver,
  type LlmCredentialScope,
} from "../credentials";
import { redactUrl } from "./redaction";
import { REASONING_EFFORTS } from "../../../shared/llm/models";
import type { LlmModelSettings } from "../../../shared/llm/decorators";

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
 * @description Token accounting for one provider call
 * @summary Counts are token units reported by the provider. `inputTokens` is the
 * part of the prompt neither read from nor written to the cache. `totalTokens`,
 * `cacheReadTokens`, `cacheWriteTokens`, and `reasoningTokens` are optional
 * because not every provider reports every bucket; the stream parser preserves
 * the last numeric value it observed for each. `serviceTier`, when present, is
 * the tier the provider reported serving the call.
 * @interface LlmUsage
 * @category Llm
 */
export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  /**
   * @description Service tier the provider reported serving the request
   * @summary Set from the provider's response, never from the request. A
   * provider may report a different tier than the one asked for (for example
   * `default` after a fast request it did not honour). Absent when the
   * provider reports none.
   * @type {string}
   */
  serviceTier?: string;
}

/**
 * @description Declaration of a tool offered to the model
 * @summary `parameters` is the JSON Schema object passed through to the
 * provider as `function.parameters`; this module does not validate it.
 * @interface LlmToolDefinition
 * @category Llm
 */
export interface LlmToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, any>;
}

/**
 * @description A tool call requested by the model
 * @summary `arguments` is the provider's JSON-encoded argument string, kept as
 * a string because it arrives incrementally and may be malformed until the
 * call is complete.
 * @interface LlmToolCall
 * @category Llm
 */
export interface LlmToolCall {
  id: string;
  name: string;
  arguments: string;
}

/**
 * @description One token log-probability entry
 * @summary `logprob` is the provider's score for `token`; `topLogprobs` (when
 * requested and supported) carries the best alternative tokens and scores.
 * @interface LlmLogprob
 * @category Llm
 */
export interface LlmLogprob {
  token: string;
  logprob: number;
  topLogprobs?: Array<{ token: string; logprob: number }>;
}

/**
 * @description Fill-in-the-middle completion input
 * @summary Sent to the FIM endpoint instead of a chat message list. `maxTokens`
 * overrides the request-level `maxTokens` for this call only.
 * @interface LlmFimRequest
 * @category Llm
 */
export interface LlmFimRequest {
  prompt: string;
  suffix?: string;
  maxTokens?: number;
}

/**
 * @description Reasoning-effort hint for providers that support it
 * @summary `effort` is one of the levels of the model (free text) or of the provider. It goes
 * as `reasoning_effort` (not when it is `off`), or as the parameters the model maps the level to;
 * a model or provider that takes no such level sends nothing. `enabled` is accepted in the
 * vocabulary but is not translated by the request builder in this module.
 * @interface LlmReasoningRequest
 * @category Llm
 */
export interface LlmReasoningRequest {
  effort?: string;
  enabled?: boolean;
}

/**
 * @description A provider-agnostic chat or fill-in-the-middle request
 * @summary `system` is prepended as a `system` message before `messages`.
 * When `fim` is present the request is sent to the FIM endpoint and the chat
 * fields (other than `temperature`, `stop`, and `maxTokens`) are ignored.
 * `tools`/`toolChoice`, `logprobs`/`topLogprobs`, and `reasoning` are only
 * forwarded for providers that understand them; `extra` is spread last and may
 * override any generated wire field. `signal` aborts the request; the service
 * converts an aborted request into a {@link LlmServiceError}.
 * @interface LlmRequest
 * @category Llm
 */
export interface LlmRequest {
  messages?: LlmMessage[];
  system?: string;
  /**
   * @description Text of the agent of the conversation, apart from the harness system prompt
   * @summary Set by `AgentLoopService` from the resolved agent runtime or the caller's
   * `systemPrompt`. Provider adapters ignore it; a provider that runs a system prompt of its own
   * (a CLI) appends it instead. Never serialized as a wire field.
   * @type {string}
   */
  agentInstructions?: string;
  /**
   * @description Whether the turn may load the project instruction files
   * @summary Set by `AgentLoopService` from the resolved agent runtime; `false` keeps every
   * instruction file out of the turn. Absent means true. Never serialized as a wire field.
   * @type {boolean}
   */
  projectInstructions?: boolean;
  model?: string;
  tools?: LlmToolDefinition[];
  toolChoice?:
    | "auto"
    | "none"
    | "required"
    | { type: "function"; function: { name: string } };
  temperature?: number;
  topP?: number;
  /**
   * @description Ask the model for a JSON object answer
   * @summary `"json"` maps to the wire field of each protocol; absent sends
   * nothing. A protocol that does not take the parameter omits it.
   * @type {"json"}
   */
  responseFormat?: "json";
  /**
   * @description Ask the provider to search the web before answering
   * @summary `contextSize` is forwarded only to protocols that take it;
   * absent sends no size. Absent means no search.
   * @type {{ contextSize?: "low" | "medium" | "high" }}
   */
  webSearch?: { contextSize?: "low" | "medium" | "high" };
  seed?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  maxTokens?: number;
  stop?: string | string[];
  reasoning?: LlmReasoningRequest;
  prefix?: boolean;
  logprobs?: boolean;
  topLogprobs?: number;
  includeReasoningContent?: boolean;
  /**
   * @description Ask for the provider's fast service tier
   * @summary Set by the agent loop only when the turn requested Fast mode and
   * the provider/model advertises it; each client maps it to its own wire field.
   * Omitted for standard routing, so a provider never receives the field unless
   * Fast mode was chosen for a capable model.
   * @type {boolean}
   */
  fastMode?: boolean;
  fim?: LlmFimRequest;
  /**
   * @description Harness-internal session-routing metadata
   * @summary Set by `AgentLoopService` on `agent/request` so context handlers
   * (time context, latest reminder, and similar) can resolve the owning session.
   * It is routing metadata only and is never serialized to the provider.
   * @type {string}
   */
  sessionId?: string;
  extra?: Record<string, any>;
  /**
   * @description Request/organization scope for credential resolution.
   * @summary When present and the provider was configured with a
   * `${credential:...}` reference, the reference is resolved for this request
   * against the project → workspace → organization chain, and the resulting
   * key is used for this call only. Omitted means the process-wide
   * default-org credential is used, preserving single-organization behavior.
   * @type {LlmCredentialScope}
   */
  credentialScope?: LlmCredentialScope;
  signal?: AbortSignal;
}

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
 * @description Final result of a streamed completion
 * @summary Projected from the accumulated stream state: the synthesized
 * assistant message (with `toolCalls` and `reasoningContent` when present),
 * the token usage, the normalized finish reason, and every collected logprob.
 * `model` is the model the stream reported as serving the answer, when it
 * reported one; otherwise it is the requested model.
 * @interface LlmResponse
 * @category Llm
 */
export interface LlmResponse {
  message: LlmMessage;
  usage: LlmUsage;
  finishReason: LlmFinishReason;
  logprobs: LlmLogprob[];
  /** Model that served the answer, from the stream; the requested model when none was reported. */
  model?: string;
}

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

/**
 * @description Resolved configuration for an LLM provider client
 * @summary Produced by {@link resolveLlmConfig}. `timeoutMs` is in
 * milliseconds and bounds the whole HTTP request (default
 * {@link DEFAULT_LLM_TIMEOUT_MS}); `baseUrl` is the provider origin (any
 * credentials, query, or fragment in it are stripped by {@link redactUrl}
 * before it is logged), `model` the default model id. `fetch` optionally
 * replaces the global fetch
 * implementation, and `chatPath`/`fimPath` override the endpoint suffixes.
 * `responses` supplies scripted answers for the offline mock provider.
 * @interface LlmServiceConfig
 * @category Llm
 */
export interface LlmServiceConfig {
  provider: LlmProvider;
  baseUrl: string;
  apiKey?: string;
  model: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
  fetch?: typeof fetch;
  chatPath?: string;
  fimPath?: string;
  responses?: LlmOfflineResponse[];
  credentialResolver?: LlmCredentialResolver;
  credentialProvider?: string;
  /**
   * @description Use `apiKey` only, never the key of the environment
   * @summary Set when a saved setting chose the address, so the environment key
   * is not sent there even when both addresses are equal.
   * @type {boolean}
   */
  noEnvironmentKey?: boolean;
  /**
   * @description Whether the key may still go to `baseUrl`
   * @summary Set by the selector for a saved provider. A request takes its address when the
   * service is made and its key when it is sent; a save in between answers `false` here and the
   * request is refused, so a key written for another host does not reach this one.
   */
  addressCurrent?: () => boolean;
  /**
   * @description What the provider declares for its models, by model id
   * @summary Set by the selector from the provider contribution; {@link buildOpenAiRequestBody}
   * reads the entry of the requested model.
   * @type {Record<string, LlmModelSettings>}
   */
  modelSettings?: Record<string, LlmModelSettings>;
}

/**
 * @description Per-call overrides when streaming from an {@link LlmClient}
 * @summary `path` overrides the configured endpoint, `signal` aborts the
 * request, `apiKey` overrides the provider key for this call only (used for
 * request-scoped credential resolution and never logged), and `headers` are
 * merged over the client's configured headers.
 * @interface LlmClientStreamOptions
 * @category Llm
 */
export interface LlmClientStreamOptions {
  path?: string;
  signal?: AbortSignal;
  /**
   * @description Per-call API key override.
   * @summary Set by the service when a request-scoped credential was resolved;
   * it takes precedence over the client's configured key for this call only and
   * must never be logged.
   */
  apiKey?: string;
  headers?: Record<string, string>;
}

/**
 * @description Minimal transport contract implemented by every LLM client
 * @summary `stream` POSTs the prepared wire body and yields the raw Server-Sent
 * Event `data:` payloads in order (JSON strings, ending with `[DONE]` for the
 * HTTP client); parsing is the service's responsibility. `close` is optional
 * and releases any client resources.
 * @interface LlmClient
 * @category Llm
 */
export interface LlmClient {
  readonly provider: string;
  /**
   * @description The client may send a `provider_replay` frame
   * @summary Only then does the service keep that frame on the assistant message, so a
   * provider that merely writes the field on its wire cannot put it in the log.
   */
  readonly emitsReplay?: boolean;
  stream(
    body: Record<string, unknown>,
    options?: LlmClientStreamOptions
  ): AsyncIterable<string>;
  close?(): Promise<void>;
}

/**
 * @description Scripted answer consumed by {@link MockLlmClient}
 * @summary When queued, the mock replays `reasoning`, `text`, `toolCalls`, a
 * finish frame, and a usage frame, then `[DONE]`. `delayMs` suspends the
 * stream before the first frame and is interruptible through the request
 * signal; `error` makes the stream throw a {@link LlmServiceError};
 * `rawFrames` bypasses frame generation and yields the strings verbatim.
 * @interface LlmOfflineResponse
 * @category Llm
 */
export interface LlmOfflineResponse {
  text?: string;
  reasoning?: string;
  toolCalls?: Array<LlmToolCall | { id?: string; name: string; arguments: string }>;
  finishReason?: LlmFinishReason;
  usage?: Partial<LlmUsage>;
  error?: string;
  delayMs?: number;
  rawFrames?: string[];
}

/**
 * @description Shape of the environment groups read by LLM configuration
 * @summary `harness.llm.*` is the current group and `llm.*` the legacy group;
 * both are populated with defaults in {@link LlmEnvironment} and resolved with
 * explicit config first, then `harness.llm`, then `llm`, then built-in
 * defaults.
 * @interface LlmEnvironmentShape
 * @category Llm
 */
export interface LlmEnvironmentShape {
  harness: {
    llm: {
      provider: LlmProvider;
      baseUrl: string;
      apiKey: string;
      model: string;
      timeoutMs: number;
    };
  };
  llm: {
    baseUrl: string;
    apiKey: string;
    model: string;
  };
}

/**
 * @description Accumulated process-wide LLM configuration
 * @summary Reads the `HARNESS__LLM__*` group into `harness.llm` and the legacy
 * `LLM__*` group into `llm`, with empty strings and the `custom` provider as
 * defaults. {@link resolveLlmConfig} and {@link resolveConfiguredLlmProvider}
 * read it; it is intentionally not typed as mutable configuration.
 * @const LlmEnvironment
 * @category Llm
 */
export const LlmEnvironment = Environment.accumulate({
  harness: {
    llm: {
      provider: "custom" as LlmProvider,
      baseUrl: "",
      apiKey: "",
      model: "",
      timeoutMs: 60_000,
    },
  },
  llm: {
    baseUrl: "",
    apiKey: "",
    model: "",
  },
});

/**
 * @description EventBus channel carrying every streamed {@link LlmStreamChunk}
 * @summary {@link BaseLlmService.stream} dispatches each chunk on this channel
 * after invoking the caller's handler, so live consumers can observe the same
 * stream without being the handler.
 * @const LLM_STREAM_CHANNEL
 * @category Llm
 */
export const LLM_STREAM_CHANNEL = "llm/stream";

/**
 * @description Address of the offline mock provider
 * @summary A synthetic URL that is never dialed.
 * @const MOCK_LLM_BASE_URL
 * @category Llm
 */
export const MOCK_LLM_BASE_URL = "mock://llm";

/**
 * @description Model id of the offline mock provider when none is configured
 * @const MOCK_LLM_MODEL
 * @category Llm
 */
export const MOCK_LLM_MODEL = "mock-model";

/**
 * @description Default request timeout in milliseconds (60 000)
 * @summary Applied by {@link resolveLlmConfig} and by
 * {@link ChatCompletionsClient.stream} to abort a stalled HTTP request.
 * @const DEFAULT_LLM_TIMEOUT_MS
 * @category Llm
 */
export const DEFAULT_LLM_TIMEOUT_MS = 60_000;

/**
 * @description Default OpenAI-compatible chat completions path
 * @summary Appended to the provider base URL when `chatPath` is not configured.
 * @const DEFAULT_CHAT_PATH
 * @category Llm
 */
export const DEFAULT_CHAT_PATH = "/chat/completions";

/**
 * @description Default fill-in-the-middle path
 * @summary Appended to the provider base URL for requests carrying a
 * {@link LlmFimRequest} when `fimPath` is not configured.
 * @const DEFAULT_FIM_PATH
 * @category Llm
 */
export const DEFAULT_FIM_PATH = "/beta/completions";

function envString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function envNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function envProvider(value: unknown): LlmProvider | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

/**
 * @description Whether a value looks like an {@link LlmServiceConfig}
 * @summary A structural guard: any non-null object that is not a decaf
 * {@link Context} and owns at least one of `provider`, `model`, `baseUrl`, or
 * `responses`. It does not validate field types, so callers still rely on
 * {@link resolveLlmConfig} to fill and normalize the configuration.
 * @param {unknown} value - the candidate value.
 * @returns {boolean} true when the value is a configuration-like plain object.
 * @function isLlmConfigLike
 * @category Llm
 */
export function isLlmConfigLike(value: unknown): value is LlmServiceConfig {
  if (!value || typeof value !== "object" || value instanceof Context) {
    return false;
  }
  return (
    "provider" in value ||
    "model" in value ||
    "baseUrl" in value ||
    "responses" in value
  );
}

/**
 * @description Find the first configuration argument in a call site
 * @summary Scans the trailing decaf arguments of a service method and returns
 * the first value accepted by {@link isLlmConfigLike}. Returns `undefined`
 * when the call carries no explicit configuration.
 * @param {Array<unknown>} args - the contextual arguments to scan.
 * @returns {LlmServiceConfig | undefined} the explicit configuration, if any.
 * @function findLlmConfig
 * @category Llm
 */
export function findLlmConfig(
  args: readonly unknown[]
): LlmServiceConfig | undefined {
  return args.find(isLlmConfigLike) as LlmServiceConfig | undefined;
}

function resolveReferenceForProvider(
  resolver: LlmCredentialResolver,
  value: string,
  providerId?: string
): Promise<string> {
  if (providerId && typeof resolver.resolveForProvider === "function") {
    return resolver.resolveForProvider(value, providerId);
  }
  return resolver.resolve(value);
}

/** Whether two provider addresses are the same one, ignoring trailing slashes. */
export function sameAddress(left: string, right: string): boolean {
  const plain = (value: string): string => value.trim().replace(/\/+$/, "");
  return plain(left) === plain(right);
}

/**
 * @description Resolve a provider configuration from explicit values and the environment
 * @summary Applies a fixed precedence per field: the explicit configuration,
 * then `harness.llm`, then the legacy `llm` group. The environment address,
 * key and `harness.llm.model` belong only to the provider the environment
 * names. The environment key is used only when the resolved address is the
 * environment's own address: without a configured address, or with another one,
 * no key is taken from the environment. No vendor address, model or key
 * variable is a default; only `mock` has its own. `timeoutMs` is in
 * milliseconds, `chatPath`/`fimPath` default to {@link DEFAULT_CHAT_PATH} and
 * {@link DEFAULT_FIM_PATH}, and `responses`/`headers`/`fetch` are taken from
 * the explicit configuration only. `credentialResolver` falls back to the
 * process-wide resolver registered by `setDefaultLlmCredentialResolver`, which
 * bootstrap points at the scoped credential-binding hierarchy.
 * @param {LlmProvider} provider - the provider being resolved.
 * @param {Partial<LlmServiceConfig>} [explicit] - the caller-supplied configuration.
 * @returns {LlmServiceConfig} a fully populated configuration; it never throws.
 * @function resolveLlmConfig
 * @category Llm
 */
export function resolveLlmConfig(
  provider: LlmProvider,
  explicit?: Partial<LlmServiceConfig>
): LlmServiceConfig {
  const harness = LlmEnvironment.harness?.llm;
  const legacy = LlmEnvironment.llm;
  const named = resolveConfiguredLlmProvider() === provider;
  const environmentUrl = named
    ? envString(harness?.baseUrl) ?? envString(legacy?.baseUrl)
    : undefined;
  const baseUrl =
    envString(explicit?.baseUrl) ??
    environmentUrl ??
    (provider === "mock" ? MOCK_LLM_BASE_URL : "");
  const environmentKey =
    environmentUrl &&
    !explicit?.noEnvironmentKey &&
    sameAddress(baseUrl, environmentUrl)
      ? envString(harness?.apiKey) ?? envString(legacy?.apiKey)
      : undefined;
  return {
    provider,
    baseUrl,
    apiKey: envString(explicit?.apiKey) ?? environmentKey,
    ...(explicit?.noEnvironmentKey ? { noEnvironmentKey: true } : {}),
    ...(explicit?.addressCurrent ? { addressCurrent: explicit.addressCurrent } : {}),
    ...(explicit?.modelSettings ? { modelSettings: explicit.modelSettings } : {}),
    model:
      envString(explicit?.model) ??
      (named ? envString(harness?.model) : undefined) ??
      envString(legacy?.model) ??
      (provider === "mock" ? MOCK_LLM_MODEL : ""),
    timeoutMs:
      envNumber(explicit?.timeoutMs) ??
      envNumber(harness?.timeoutMs) ??
      DEFAULT_LLM_TIMEOUT_MS,
    headers: explicit?.headers,
    fetch: explicit?.fetch,
    chatPath: explicit?.chatPath ?? DEFAULT_CHAT_PATH,
    fimPath: explicit?.fimPath ?? DEFAULT_FIM_PATH,
    responses: explicit?.responses,
    credentialResolver:
      explicit?.credentialResolver ?? getDefaultLlmCredentialResolver(),
    credentialProvider: explicit?.credentialProvider,
  };
}

/**
 * @description Provider named by the environment
 * @summary Reads `harness.llm.provider`; without one it is `custom`, which has
 * no address until `HARNESS__LLM__BASE_URL` gives it one.
 * @returns {LlmProvider} the configured provider identifier.
 * @function resolveConfiguredLlmProvider
 * @category Llm
 */
export function resolveConfiguredLlmProvider(): LlmProvider {
  return envProvider(LlmEnvironment.harness?.llm?.provider) ?? "custom";
}

/** A value under an own key: level and model names are free text, so `constructor` finds nothing. */
function ownEntry<T>(
  map: Record<string, T> | undefined,
  key: string
): T | undefined {
  return map && Object.prototype.hasOwnProperty.call(map, key)
    ? map[key]
    : undefined;
}

function compact(
  value: Record<string, unknown>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  );
}

function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type?: string; text?: string } =>
        !!block && typeof block === "object"
    )
    .filter((block) => block.type === undefined || block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
}

function isImageContentBlock(
  block: unknown
): block is { type: "image_url"; image_url: { url: string } } {
  if (!block || typeof block !== "object") return false;
  const record = block as Record<string, any>;
  return (
    record.type === "image_url" &&
    !!record.image_url &&
    typeof record.image_url === "object" &&
    typeof record.image_url.url === "string" &&
    record.image_url.url.length > 0
  );
}

function unresolvedAttachmentText(block: Record<string, any>): string | undefined {
  if (block.type !== "image" && block.type !== "file") return undefined;
  const attachment = block.attachment;
  if (!attachment || typeof attachment !== "object") return undefined;
  const filename =
    typeof attachment.filename === "string" && attachment.filename.length > 0
      ? attachment.filename
      : "attachment";
  const contentType =
    typeof attachment.contentType === "string" && attachment.contentType.length > 0
      ? attachment.contentType
      : "application/octet-stream";
  const size = typeof attachment.size === "number" ? attachment.size : 0;
  const digest =
    typeof attachment.sha256 === "string" ? attachment.sha256.slice(0, 8) : "";
  if (block.type === "image") {
    return `[image ${JSON.stringify(filename)} (${contentType}, ${size} bytes, sha256:${digest}) was not attached to this request; its contents are not available.]`;
  }
  return `[File ${JSON.stringify(filename)} (${contentType}, ${size} bytes, sha256:${digest}) was uploaded, but its contents cannot be read in this message. Report that limitation to the user if its contents are needed; do not claim to have read it.]`;
}

/**
 * Content sent for one non-assistant message: the joined text, or the ordered
 * text and image parts when a user message carries an image. A durable
 * attachment block that reached a serializer unresolved becomes a text
 * placeholder so an attachment is never dropped silently.
 */
function messageContent(content: unknown): string | Array<Record<string, unknown>> {
  if (!Array.isArray(content) || !content.some(isImageContentBlock)) {
    if (!Array.isArray(content)) return contentToText(content);
    const hasUnresolved = content.some(
      (block) => !!block && typeof block === "object" && unresolvedAttachmentText(block as Record<string, any>) !== undefined
    );
    if (!hasUnresolved) return contentToText(content);
  }
  const parts: Array<Record<string, unknown>> = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const record = block as Record<string, any>;
    if (isImageContentBlock(record)) {
      parts.push({ type: "image_url", image_url: { url: record.image_url.url } });
      continue;
    }
    if (record.type === undefined || record.type === "text") {
      const text = typeof record.text === "string" ? record.text : "";
      if (text.length > 0) parts.push({ type: "text", text });
      continue;
    }
    const placeholder = unresolvedAttachmentText(record);
    if (placeholder) parts.push({ type: "text", text: placeholder });
  }
  return parts.length > 0 ? parts : "";
}

function collectToolCalls(
  message: LlmMessage
): Array<{ id: string; name: string; arguments: string }> {
  const fromProperty = (message as Record<string, any>).toolCalls as
    | LlmToolCall[]
    | undefined;
  if (Array.isArray(fromProperty) && fromProperty.length > 0) {
    return fromProperty.map((call) => ({
      id: call.id,
      name: call.name,
      arguments: call.arguments,
    }));
  }
  const content = message.content;
  if (!Array.isArray(content)) return [];
  return content
    .filter(
      (block): block is Record<string, any> =>
        !!block && typeof block === "object" && block.type === "tool-call"
    )
    .map((block) => ({
      id: String(block.id ?? ""),
      name: String(block.name ?? ""),
      arguments:
        typeof block.arguments === "string"
          ? block.arguments
          : JSON.stringify(block.arguments ?? {}),
    }));
}

function serializeMessage(
  message: LlmMessage,
  includeReasoningContent: boolean
): Record<string, unknown> {
  const raw = message as Record<string, any>;
  const role = message.role as LlmRole;
  const text = contentToText(message.content);
  const toolCalls = collectToolCalls(message);
  const toolCallId = raw.toolCallId ?? raw.tool_call_id;
  const reasoning =
    typeof raw.reasoningContent === "string"
      ? raw.reasoningContent
      : typeof raw.reasoning_content === "string"
        ? raw.reasoning_content
        : undefined;

  if (role === "tool") {
    return compact({
      role,
      content: text,
      name: raw.name,
      tool_call_id: toolCallId,
    });
  }

  if (role === "assistant") {
    return compact({
      role,
      content: text.length > 0 ? text : toolCalls.length > 0 ? "" : text,
      name: raw.name,
      prefix: raw.prefix === true ? true : undefined,
      reasoning_content:
        includeReasoningContent && reasoning ? reasoning : undefined,
      tool_calls:
        toolCalls.length > 0
          ? toolCalls.map((call) => ({
              id: call.id,
              type: "function",
              function: { name: call.name, arguments: call.arguments },
            }))
          : undefined,
    });
  }

  return compact({
    role,
    content: messageContent(message.content),
    name: raw.name,
    prefix: raw.prefix === true ? true : undefined,
  });
}

/**
 * @description Build the OpenAI-compatible JSON body for a request
 * @summary For a {@link LlmFimRequest} it emits the FIM body (`prompt`,
 * `suffix`, `max_tokens`, `stream`, `stream_options`, `temperature`, `stop`)
 * and ignores the chat fields. Otherwise it prepends `system` as a `system`
 * message, serializes each {@link LlmMessage} (tool messages keep
 * `tool_call_id`; assistant messages keep tool calls and, when requested,
 * `reasoning_content`; a user message carrying `image_url` blocks becomes the
 * ordered text and image parts; `prefix` is forwarded for every non-tool role;
 * an assistant message with no text and no tool call is left out, as strict
 * providers refuse it), maps `tools`/`toolChoice`, and forwards sampling, stop,
 * and logprob options.
 * When the provider's models declare their own levels (`config.modelSettings`), `effort` is
 * sent only if the requested model has that level: as the parameters the level maps to, or
 * else as `reasoning_effort`. A provider without such levels sends `reasoning_effort` only
 * when it is in {@link REASONING_EFFORTS}. `"off"` is never sent as `reasoning_effort`.
 * `max_tokens` is the model's declared maximum, or the caller's value when it is smaller or
 * the model declares none. `service_tier: "priority"` is added only when
 * `request.fastMode` is true. `extra` is spread last and can override any generated field.
 * Undefined fields are dropped from the returned object.
 * @param {LlmServiceConfig} config - the resolved provider configuration.
 * @param {LlmRequest} request - the caller request.
 * @returns {Record<string, unknown>} the JSON-serializable wire body; no
 * network call is made and this function does not throw.
 * @function buildOpenAiRequestBody
 * @category Llm
 */
export function buildOpenAiRequestBody(
  config: LlmServiceConfig,
  request: LlmRequest
): Record<string, unknown> {
  const model = request.model ?? config.model;
  const settings = ownEntry(config.modelSettings, model);
  const limit = (asked: number | undefined): number | undefined =>
    asked !== undefined && settings?.maxTokens !== undefined
      ? Math.min(asked, settings.maxTokens)
      : asked ?? settings?.maxTokens;

  if (request.fim) {
    return compact({
      model,
      prompt: request.fim.prompt,
      suffix: request.fim.suffix,
      max_tokens: limit(request.fim.maxTokens ?? request.maxTokens),
      stream: true,
      stream_options: { include_usage: true },
      temperature: request.temperature,
      stop: request.stop,
    });
  }

  const messages: Record<string, unknown>[] = [];
  if (request.system) {
    messages.push({ role: "system", content: request.system });
  }
  for (const message of request.messages ?? []) {
    // An answer stopped or cut while the model was thinking: strict providers refuse it empty.
    if (
      message.role === "assistant" &&
      !contentToText(message.content).trim() &&
      collectToolCalls(message).length === 0
    ) {
      continue;
    }
    messages.push(
      serializeMessage(message, request.includeReasoningContent === true)
    );
  }

  const effort = request.reasoning?.effort;
  const ownLevels = Object.values(config.modelSettings ?? {}).some(
    (entry) => entry.efforts?.length
  );
  const takes =
    !!effort &&
    (ownLevels
      ? !!settings?.efforts?.includes(effort)
      : !!REASONING_EFFORTS[config.provider]);
  const parameters = takes
    ? ownEntry(settings?.reasoningParameters, effort)
    : undefined;
  return compact({
    model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    tools: request.tools?.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    })),
    tool_choice: request.toolChoice,
    temperature: request.temperature,
    top_p: request.topP,
    response_format:
      request.responseFormat === "json" ? { type: "json_object" } : undefined,
    seed: request.seed,
    frequency_penalty: request.frequencyPenalty,
    presence_penalty: request.presencePenalty,
    max_tokens: limit(request.maxTokens),
    stop: request.stop,
    logprobs: request.logprobs,
    top_logprobs: request.logprobs ? request.topLogprobs : undefined,
    prefix: request.prefix === true ? true : undefined,
    reasoning_effort:
      takes && !parameters && effort !== "off" ? effort : undefined,
    service_tier: request.fastMode === true ? "priority" : undefined,
    ...(parameters ?? {}),
    ...(request.extra ?? {}),
  });
}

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

function createStreamState(model?: string): OpenAiStreamState {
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

function joinUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/[\\/]+$/, "");
  if (base.endsWith(path)) return base;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

function combineSignals(
  ...signals: Array<AbortSignal | undefined>
): AbortSignal | undefined {
  const active = signals.filter(
    (signal): signal is AbortSignal => !!signal
  );
  if (active.length === 0) return undefined;
  if (active.length === 1) return active[0];
  const supported = (
    AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }
  ).any;
  if (supported) return supported(active);
  const controller = new AbortController();
  for (const signal of active) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener(
      "abort",
      () => controller.abort(signal.reason),
      { once: true }
    );
  }
  return controller.signal;
}

async function* parseSseBody(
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

/**
 * @description HTTP client for an OpenAI-compatible chat completions API
 * @summary Posts JSON to `baseUrl` + `chatPath` (or a per-call path), requests
 * `text/event-stream`, and yields each SSE `data:` payload string in order.
 * A configured `timeoutMs` aborts the request, and the caller's signal is
 * combined with the timeout signal. Missing credentials, non-2xx statuses, and
 * empty bodies surface as {@link LlmServiceError}. All failures are reported,
 * never silently retried.
 * @class ChatCompletionsClient
 * @category Llm
 * @example
 * ```typescript
 * const client = new ChatCompletionsClient(config);
 * for await (const frame of client.stream(body, { signal })) {
 *   // frame is a raw SSE data payload
 * }
 * ```
 */
export class ChatCompletionsClient implements LlmClient {
  /**
   * @description Create a client bound to a resolved configuration
   * @summary The configuration is retained by reference; `apiKey`, `baseUrl`,
   * `timeoutMs`, and header/path overrides are read on every call.
   * @param {LlmServiceConfig} config - the resolved provider configuration.
   */
  constructor(private readonly config: LlmServiceConfig) {}

  /**
   * @description The provider this client serves
   * @returns {string} the configured provider identifier .
   */
  get provider(): string {
    return this.config.provider;
  }

  /**
   * @description Stream raw provider frames for a prepared wire body
   * @summary POSTs the body and yields each SSE `data:` payload string as it
   * arrives. The API key comes from `options.apiKey` when the service resolved
   * a request-scoped credential, otherwise from the configured key. The
   * `authorization` header is always set to `Bearer {apiKey}` and wins over
   * configured call headers; `content-type` and `accept` are set for JSON
   * request/event-stream response. The timeout timer is always cleared when the
   * stream ends, whether it completes or fails.
   * @param {Record<string, unknown>} body - the JSON body produced by
   * {@link buildOpenAiRequestBody}.
   * @param {LlmClientStreamOptions} [options] - per-call path, abort signal,
   * API key override, and extra headers.
   * @returns {AsyncIterable<string>} the raw SSE data payloads, in order.
   * @throws {LlmServiceError} when the API key is blank or has white space inside, the response status is
   * not ok (the message includes up to 500 sanitized characters of the error
   * body), or the provider returns no body.
   */
  async *stream(
    body: Record<string, unknown>,
    options: LlmClientStreamOptions = {}
  ): AsyncIterable<string> {
    const apiKey = (options.apiKey ?? this.config.apiKey)?.trim();
    if (apiKey && /\s/.test(apiKey)) {
      throw new LlmServiceError(
        `The LLM API key of "${this.config.provider}" is invalid: it has white space inside`
      );
    }
    if (!apiKey) {
      throw new LlmServiceError(
        `LLM API key is not configured for "${this.config.provider}" (set HARNESS__LLM__API_KEY or llm.apiKey)`
      );
    }
    const controller = new AbortController();
    const timeout = this.config.timeoutMs
      ? setTimeout(() => controller.abort("LLM request timed out"), this.config.timeoutMs)
      : undefined;
    const signal = combineSignals(options.signal, controller.signal);
    const path = options.path ?? this.config.chatPath ?? DEFAULT_CHAT_PATH;
    try {
      const response = await (this.config.fetch ?? fetch)(
        joinUrl(this.config.baseUrl, path),
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "text/event-stream",
            ...this.config.headers,
            ...options.headers,
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal,
        }
      );
      if (!response.ok) {
        const detail = (await response.text().catch(() => ""))
          .replace(/\s+/g, " ")
          .slice(0, 500);
        throw new LlmServiceError(
          `LLM request failed with status ${response.status}${
            detail ? `: ${detail}` : ""
          }`
        );
      }
      if (!response.body) {
        throw new LlmServiceError("LLM provider returned no response body");
      }
      yield* parseSseBody(response.body);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  /**
   * @description Release client resources
   * @summary This client holds no sockets between calls, so it resolves
   * immediately; it exists to satisfy the {@link LlmClient} contract.
   * @returns {Promise<void>} a promise that always resolves.
   */
  async close(): Promise<void> {
    return;
  }
}

/**
 * @description Deterministic offline LLM client
 * @summary Replays queued {@link LlmOfflineResponse} entries in FIFO order and,
 * once the queue is exhausted, synthesizes a default answer that echoes the
 * last user message. Each scripted response is emitted as OpenAI-compatible
 * JSON frames followed by `[DONE]`, so the real stream parser is exercised.
 * The queue cursor advances even when a response throws.
 * @class MockLlmClient
 * @category Llm
 */
export class MockLlmClient implements LlmClient {
  private readonly responses: LlmOfflineResponse[];
  private cursor = 0;

  /**
   * @description Create a mock client with an optional initial script
   * @summary The response array is copied, so later mutation of the source
   * array does not affect this client.
   * @param {LlmServiceConfig} config - the resolved configuration; its `model`
   * is used when the request body omits one.
   * @param {Array<LlmOfflineResponse>} [responses] - initial scripted
   * responses, played in order.
   */
  constructor(
    private readonly config: LlmServiceConfig,
    responses: LlmOfflineResponse[] = []
  ) {
    this.responses = [...responses];
  }

  /**
   * @description The provider identifier for this client
   * @returns {string} always `"mock"`.
   */
  get provider(): string {
    return "mock";
  }

  /**
   * @description Append a scripted response to the playback queue
   * @summary The entry is replayed after every already-queued response. The
   * queue is unbounded and survives until the client is discarded.
   * @param {LlmOfflineResponse} response - the response to queue.
   * @returns {void}
   * @throws {LlmServiceError} when `response` is not a non-null object.
   */
  enqueue(response: LlmOfflineResponse): void {
    if (!response || typeof response !== "object") {
      throw new LlmServiceError("Mock LLM responses must be objects");
    }
    this.responses.push(response);
  }

  /**
   * @description Number of queued responses not yet played
   * @returns {number} the remaining script length; never negative.
   */
  get pending(): number {
    return Math.max(this.responses.length - this.cursor, 0);
  }

  /**
   * @description Stream OpenAI-compatible frames for a request
   * @summary Consumes the next queued response (or the synthesized default)
   * and yields JSON frame strings: a reasoning frame, a text frame, a single
   * tool-calls frame, a finish frame, a usage frame, and `[DONE]`. When
   * `rawFrames` is set, those strings are yielded verbatim and no synthetic
   * frames are produced. `delayMs` suspends before the first frame and rejects
   * with {@link LlmServiceError} if the caller aborts meanwhile.
   * @param {Record<string, unknown>} body - the wire body; only `model` and the
   * `messages` list (for the default answer) are read.
   * @param {LlmClientStreamOptions} [options] - per-call abort signal; `path`
   * and `headers` are ignored by the mock.
   * @returns {AsyncIterable<string>} the frame strings, in order.
   * @throws {LlmServiceError} when the request is aborted, or when the
   * scripted response declares an `error`.
   */
  async *stream(
    body: Record<string, unknown>,
    options: LlmClientStreamOptions = {}
  ): AsyncIterable<string> {
    const scripted =
      this.cursor < this.responses.length
        ? this.responses[this.cursor++]
        : this.defaultResponse(body);
    if (scripted.delayMs && scripted.delayMs > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, scripted.delayMs);
        options.signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(
              new LlmServiceError("Mock LLM request was aborted")
            );
          },
          { once: true }
        );
      });
    }
    if (options.signal?.aborted) {
      throw new LlmServiceError("Mock LLM request was aborted");
    }
    if (scripted.error) {
      throw new LlmServiceError(scripted.error);
    }
    if (scripted.rawFrames) {
      for (const frame of scripted.rawFrames) yield frame;
      return;
    }
    const model = String(body.model ?? this.config.model);
    if (scripted.reasoning) {
      yield JSON.stringify({
        id: "mock",
        model,
        choices: [
          {
            index: 0,
            delta: { reasoning_content: scripted.reasoning },
          },
        ],
      });
    }
    if (scripted.text) {
      yield JSON.stringify({
        id: "mock",
        model,
        choices: [{ index: 0, delta: { content: scripted.text } }],
      });
    }
    if (scripted.toolCalls?.length) {
      yield JSON.stringify({
        id: "mock",
        model,
        choices: [
          {
            index: 0,
            delta: {
              tool_calls: scripted.toolCalls.map((call, index) => ({
                index,
                id: call.id ?? `call_${index}`,
                type: "function",
                function: {
                  name: call.name,
                  arguments: call.arguments,
                },
              })),
            },
          },
        ],
      });
    }
    const finishReason =
      scripted.finishReason ??
      (scripted.toolCalls?.length ? "tool-calls" : "stop");
    yield JSON.stringify({
      id: "mock",
      model,
      choices: [
        {
          index: 0,
          delta: {},
          finish_reason:
            finishReason === "tool-calls" ? "tool_calls" : finishReason,
        },
      ],
    });
    const usage = scripted.usage ?? {};
    yield JSON.stringify({
      id: "mock",
      model,
      ...(usage.serviceTier ? { service_tier: usage.serviceTier } : {}),
      choices: [],
      usage: {
        // The wire counts the cached tokens inside the prompt; the scripted usage does not.
        prompt_tokens: (usage.inputTokens ?? 0) + (usage.cacheReadTokens ?? 0),
        completion_tokens: usage.outputTokens ?? 0,
        total_tokens:
          usage.totalTokens ??
          (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0),
        prompt_cache_hit_tokens: usage.cacheReadTokens,
      },
    });
    yield "[DONE]";
  }

  /**
   * @description Release client resources
   * @summary The mock holds no external resources, so this resolves
   * immediately; the queue itself is retained.
   * @returns {Promise<void>} a promise that always resolves.
   */
  async close(): Promise<void> {
    return;
  }

  private defaultResponse(body: Record<string, unknown>): LlmOfflineResponse {
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const lastUser = [...messages]
      .reverse()
      .find((message: any) => message?.role === "user");
    const prompt =
      typeof lastUser?.content === "string" ? lastUser.content : "";
    return {
      text: prompt
        ? `Mock response: ${prompt}`
        : "This is a deterministic mock response.",
      finishReason: "stop",
    };
  }
}

/**
 * @description Test whether a credential-resolution error means the binding or
 * secret does not exist yet.
 * @summary Such a reference is deferred to per-request resolution instead of
 * failing the boot. Any other resolution failure is a real configuration error
 * and still fails closed at boot.
 * @param {unknown} error - error raised by the credential resolver.
 * @returns {boolean} `true` for `BINDING_NOT_FOUND` or
 * `CREDENTIAL_NOT_FOUND`, `false` otherwise.
 */
function isUnboundCredential(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    scopeCode?: unknown;
    credentialCode?: unknown;
  };
  return (
    candidate.scopeCode === "BINDING_NOT_FOUND" ||
    candidate.credentialCode === "CREDENTIAL_NOT_FOUND"
  );
}

/**
 * @description Base class for every LLM provider service
 * @summary A decaf `ClientBasedService` that owns one {@link LlmClient} plus
 * its {@link LlmServiceConfig}. Subclasses supply the provider id and the
 * client/config factories; this class builds the wire body, drives the stream,
 * parses frames, and publishes each chunk on {@link LLM_STREAM_CHANNEL}.
 * Clients are created by {@link BaseLlmService.initialize} and assigned to the
 * service by the inherited `boot`; calling {@link BaseLlmService.stream} before
 * boot fails when the inherited client accessor is used.
 * @class BaseLlmService
 * @category Llm
 * @example
 * ```typescript
 * function onChunk(chunk: LlmStreamChunk): void {
 *   if (chunk.type === "text-delta") process.stdout.write(chunk.text);
 * }
 * const response = await service.stream(request, onChunk);
 * ```
 */
export abstract class BaseLlmService extends ClientBasedService<
  LlmClient,
  LlmServiceConfig
> {
  /**
   * @description Event bus used to republish stream chunks
   * @summary Injected by the decaf service container as `harness-event-bus`.
   * Every chunk delivered to the caller's handler is also dispatched on
   * {@link LLM_STREAM_CHANNEL}.
   * @type {EventBus}
   * @protected
   */
  @service("harness-event-bus")
  protected bus!: EventBus;

  private credentialReference?: string;
  private credentialResolver?: LlmCredentialResolver;
  private credentialConfig?: LlmServiceConfig;

  /**
   * @description Create the service
   * @summary Configuration and the provider client are assigned later by the
   * inherited `boot`, which calls {@link BaseLlmService.initialize}.
   */
  constructor() {
    super();
  }

  /**
   * @description Provider identifier implemented by this service
   * @summary Subclasses declare the constant {@link LlmProvider} they serve.
   * @type {LlmProvider}
   * @protected
   */
  protected abstract readonly providerId: LlmProvider;

  /**
   * @description Create the transport client for a resolved configuration
   * @summary Called once per initialization; the returned client is retained
   * by the service and closed on shutdown.
   * @param {LlmServiceConfig} config - the resolved configuration.
   * @returns {LlmClient} the provider client.
   * @protected
   */
  protected abstract createClient(config: LlmServiceConfig): LlmClient;

  /**
   * @description Resolve this provider's configuration
   * @summary Subclasses merge {@link resolveLlmConfig} with provider-specific
   * defaults; the explicit configuration is optional.
   * @param {LlmServiceConfig} [explicit] - the caller-supplied configuration.
   * @returns {LlmServiceConfig} the effective configuration.
   * @protected
   */
  protected abstract resolveConfig(
    explicit?: LlmServiceConfig
  ): LlmServiceConfig;

  /**
   * @description Resolve configuration and create the provider client
   * @summary Extracts an explicit {@link LlmServiceConfig} from the trailing
   * decaf arguments when one is present, resolves the effective configuration,
   * logs a summary (model, base URL, and whether an API key exists — never the
   * key itself), and returns the new client. A `${credential:...}` reference
   * whose binding or secret does not exist yet is deferred to per-request
   * resolution (the boot-time key is left empty) instead of failing the boot;
   * every other resolution failure still fails closed here. The inherited
   * `boot` consumes this result and assigns `config`/`client`; this method does
   * not mutate the service.
   * @param {...ContextualArgs} args - optional decaf context/configuration
   * arguments.
   * @returns {Promise<Object>} resolves to `{ config, client }` where `config`
   * is the {@link LlmServiceConfig} and `client` is the {@link LlmClient}.
   */
  async initialize(
    ...args: ContextualArgs<any>
  ): Promise<{ config: LlmServiceConfig; client: LlmClient }> {
    const { log } = (await this.logCtx(args, "initialize", true)).for(
      this.initialize
    );
    const config = this.resolveConfig(findLlmConfig(args));
    const resolvedConfig = await this.resolveCredentialConfig(config);
    this.credentialConfig = resolvedConfig;
    this.credentialReference = containsCredentialReference(config.apiKey)
      ? config.apiKey
      : undefined;
    this.credentialResolver = config.credentialResolver;
    if (this.credentialReference && !resolvedConfig.apiKey) {
      log.warn(
        `LLM provider "${resolvedConfig.provider}" credential reference is unresolved at boot; requests resolve per scope and fail closed when unresolved`
      );
    }
    log.info(`Initializing ${resolvedConfig.provider} LLM service`, {
      model: resolvedConfig.model,
      baseUrl: redactUrl(resolvedConfig.baseUrl),
      hasApiKey: !!resolvedConfig.apiKey,
      hasCredentialReference: !!this.credentialReference,
    });
    return {
      config: resolvedConfig,
      client: this.createClient(resolvedConfig),
    };
  }

  /**
   * @description Resolve a boot-time `${credential:...}` reference.
   * @summary When the provider's configured key contains a credential
   * reference, the reference is resolved through the configured resolver
   * before the client is created. A binding or secret that does not exist yet
   * (`BINDING_NOT_FOUND`/`CREDENTIAL_NOT_FOUND`) is deferred to per-request
   * resolution by returning an empty `apiKey`, so a fresh store or a
   * multi-tenant binding created after boot does not abort the boot. Any other
   * failure raises {@link LlmCredentialError}, so a genuinely bad
   * configuration still fails closed at boot.
   * @param {LlmServiceConfig} config - the resolved provider configuration.
   * @returns {Promise<LlmServiceConfig>} the configuration with the reference
   * replaced by the resolved key, or an empty key when resolution is deferred.
   * @throws {LlmCredentialError} `CREDENTIAL_RESOLVER_MISSING` when a reference
   * is set but no resolver is available, `CREDENTIAL_RESOLUTION_FAILED` for a
   * non-deferrable resolution failure, or `CREDENTIAL_REFERENCE_UNRESOLVED`
   * when the resolver yields an empty value.
   * @protected
   */
  protected async resolveCredentialConfig(
    config: LlmServiceConfig
  ): Promise<LlmServiceConfig> {
    const source = config.apiKey;
    if (!containsCredentialReference(source)) return config;
    const resolver = config.credentialResolver;
    if (!resolver || typeof resolver.resolve !== "function") {
      throw new LlmCredentialError(
        "CREDENTIAL_RESOLVER_MISSING",
        `LLM provider "${config.provider}" is configured with a credential reference but no credential resolver is available`,
        { reference: source }
      );
    }
    let resolved: string;
    try {
      resolved = await resolveReferenceForProvider(
        resolver,
        source,
        config.credentialProvider
      );
    } catch (error: unknown) {
      if (isUnboundCredential(error)) {
        // Defer to per-request resolution. A multi-tenant binding may be created
        // after boot (and an organization-level default may be absent on a fresh
        // store), so "no binding/secret yet" must not prevent the server from
        // starting. Each request still resolves and fails closed when unresolved.
        return { ...config, apiKey: "" };
      }
      throw new LlmCredentialError(
        "CREDENTIAL_RESOLUTION_FAILED",
        `Failed to resolve the "${config.provider}" LLM credential reference`,
        { reference: source, cause: error }
      );
    }
    if (typeof resolved !== "string" || resolved.trim().length === 0) {
      throw new LlmCredentialError(
        "CREDENTIAL_REFERENCE_UNRESOLVED",
        `The "${config.provider}" LLM credential reference did not resolve to a value`,
        { reference: source }
      );
    }
    return {
      ...config,
      apiKey: this.validateResolvedCredential(resolved),
    };
  }

  /**
   * @description Resolve the provider key for one request's credential scope.
   * @summary A request-scoped key is produced only when the provider was
   * configured with a `${credential:...}` reference and the request carries a
   * project/workspace/organization scope. The reference is then resolved
   * through the resolver's scoped path (project → workspace → organization).
   * When a scope is supplied but the resolver has no scoped path, the request
   * fails closed with `CREDENTIAL_RESOLVER_MISSING` instead of borrowing a
   * different key. Any resolution failure propagates as a
   * {@link LlmCredentialError}, so a request whose referenced secret cannot be
   * resolved fails closed instead of using a different key. The resolved value
   * is confined to the resolver/provider call, returned to the caller only, and
   * is never logged.
   * @param {LlmCredentialScope} [scope] - the request's credential scope.
   * @returns {Promise<(string|undefined)>} the per-request key, or `undefined`
   * when the boot-time key should be used.
   * @throws {LlmCredentialError} `CREDENTIAL_RESOLVER_MISSING` when a reference
   * is set but no resolver is available or a scoped request meets a resolver
   * with no scoped path, `CREDENTIAL_RESOLUTION_FAILED` when the scoped lookup
   * fails, or `CREDENTIAL_REFERENCE_UNRESOLVED` when the reference resolves to
   * an empty value.
   * @protected
   */
  protected async resolveRequestApiKey(
    scope?: LlmCredentialScope
  ): Promise<string | undefined> {
    if (!this.credentialReference) return undefined;
    const resolver = this.credentialResolver;
    if (!resolver) {
      throw new LlmCredentialError(
        "CREDENTIAL_RESOLVER_MISSING",
        `LLM provider "${this.config.provider}" is configured with a credential reference but no credential resolver is available`,
        { reference: this.credentialReference }
      );
    }
    let resolved: string;
    try {
      const providerId = this.config.credentialProvider;
      if (scope) {
        if (
          providerId &&
          typeof resolver.resolveScopedForProvider === "function"
        ) {
          resolved = await resolver.resolveScopedForProvider(
            this.credentialReference,
            scope,
            providerId
          );
        } else if (typeof resolver.resolveScoped === "function") {
          resolved = await resolver.resolveScoped(
            this.credentialReference,
            scope
          );
        } else {
          throw new LlmCredentialError(
            "CREDENTIAL_RESOLVER_MISSING",
            `LLM provider "${this.config.provider}" cannot resolve a request-scoped credential: the resolver has no scoped path`,
            { reference: this.credentialReference }
          );
        }
      } else {
        resolved = await resolveReferenceForProvider(
          resolver,
          this.credentialReference,
          providerId
        );
      }
    } catch (error: unknown) {
      if (error instanceof LlmCredentialError) throw error;
      throw new LlmCredentialError(
        "CREDENTIAL_RESOLUTION_FAILED",
        `Failed to resolve the "${this.config.provider}" LLM credential reference for the request scope`,
        { reference: this.credentialReference, cause: error }
      );
    }
    if (typeof resolved !== "string" || resolved.trim().length === 0) {
      throw new LlmCredentialError(
        "CREDENTIAL_REFERENCE_UNRESOLVED",
        `The "${this.config.provider}" LLM credential reference did not resolve to a value for the request scope`,
        { reference: this.credentialReference }
      );
    }
    return this.validateResolvedCredential(resolved);
  }

  protected validateResolvedCredential(value: string): string {
    return value;
  }

  async refreshCredential(): Promise<boolean> {
    const resolver = this.credentialResolver;
    const source = this.credentialReference;
    if (!resolver || !source) return false;
    const providerId = this.config.credentialProvider;
    const resolved =
      providerId && typeof resolver.refreshForProvider === "function"
        ? await resolver.refreshForProvider(source, providerId)
        : resolver.refresh
          ? await resolver.refresh(source)
          : providerId && typeof resolver.resolveForProvider === "function"
            ? await resolver.resolveForProvider(source, providerId)
            : await resolver.resolve(source);
    if (typeof resolved !== "string" || resolved.trim().length === 0) {
      throw new LlmCredentialError(
        "CREDENTIAL_REFERENCE_UNRESOLVED",
        `The "${this.config.provider}" LLM credential reference did not resolve to a value`,
        { reference: source }
      );
    }
    const value = this.validateResolvedCredential(resolved);
    if (this.credentialConfig) {
      this.credentialConfig.apiKey = value;
    }
    return true;
  }

  /**
   * @description Provider served by this service
   * @returns {LlmProvider} the resolved provider identifier.
   * @throws {Error} when read before `boot` assigned the configuration.
   */
  get provider(): LlmProvider {
    return this.config.provider;
  }

  /**
   * @description Default model id from the resolved configuration
   * @returns {string} the configured model name.
   * @throws {Error} when read before `boot` assigned the configuration.
   */
  get modelName(): string {
    return this.config.model;
  }

  /**
   * @description Whether the service has a client and configuration
   * @returns {boolean} true when both the client and configuration are
   * assigned; it does not probe the provider.
   */
  get ready(): boolean {
    return !!this._client && !!this._config;
  }

  /**
   * @description Run one completion and stream its chunks to the caller
   * @summary Builds the wire body, selects the FIM or chat path, and iterates
   * the client's raw frames. Each parsed {@link LlmStreamChunk} is passed to
   * `onChunk` and then dispatched on {@link LLM_STREAM_CHANNEL}; the stream
   * stops early on a literal `[DONE]` frame, after which terminal chunks are
   * emitted. Usage and finish information are accumulated into the returned
   * response. When the request carries a `credentialScope` and the provider was
   * configured with a credential reference, the key is resolved for that scope
   * for this call only; no secret is logged. A fast-tier request that the provider
   * serves on another tier completes on the served tier (reported in
   * `usage.serviceTier`) and logs a warning. An already-aborted signal fails
   * before any request is made.
   * @param {LlmRequest} request - the completion request.
   * @param {LlmChunkHandler} onChunk - awaited once per chunk, in order.
   * @param {...MaybeContextualArg} args - optional decaf context arguments
   * forwarded to the event dispatch.
   * @returns {Promise<LlmResponse>} the accumulated completion result.
   * @throws {LlmServiceError} when the request is aborted (before start or
   * during streaming), when a provider or parse error occurs, or when any
   * other failure is wrapped as an LLM stream error.
   */
  async stream(
    request: LlmRequest,
    onChunk: LlmChunkHandler,
    ...args: MaybeContextualArg<any>
  ): Promise<LlmResponse> {
    const { log } = (await this.logCtx(args, "stream", true)).for(
      this.stream
    );
    if (request.signal?.aborted) {
      throw new LlmServiceError("LLM request was aborted before it started");
    }
    const body = this.buildRequestBody(request);
    const path = request.fim
      ? this.config.fimPath ?? DEFAULT_FIM_PATH
      : this.config.chatPath ?? DEFAULT_CHAT_PATH;
    const state = createStreamState(request.model ?? this.config.model);
    log.info(`Streaming ${this.config.provider} completion`, {
      model: request.model ?? this.config.model,
      path,
      messages: request.messages?.length ?? 0,
      tools: request.tools?.length ?? 0,
    });

    try {
      const requestApiKey = await this.resolveRequestApiKey(
        request.credentialScope
      );
      // after the key was read: a key written for a new address is seen with that address
      if (this.config.addressCurrent?.() === false) {
        throw new LlmServiceError(
          `The address of "${this.config.provider}" changed as the request was starting; send it again`
        );
      }
      for await (const frame of this.client.stream(body, {
        path,
        signal: request.signal,
        ...(requestApiKey ? { apiKey: requestApiKey } : {}),
      })) {
        for (const chunk of parseOpenAiFrame(frame, state)) {
          await onChunk(chunk);
          await this.bus.dispatch(LLM_STREAM_CHANNEL, chunk, ...args);
        }
        if (frame === "[DONE]") break;
      }
      if (!this.client.emitsReplay) state.replay = undefined;
      for (const chunk of finalizeOpenAiStream(state)) {
        await onChunk(chunk);
        await this.bus.dispatch(LLM_STREAM_CHANNEL, chunk, ...args);
      }
    } catch (error) {
      if (request.signal?.aborted) {
        const aborted = new LlmServiceError("LLM request was aborted");
        log.warn(`Aborted ${this.config.provider} completion`, {
          model: request.model ?? this.config.model,
        });
        throw aborted;
      }
      if (error instanceof LlmServiceError) {
        log.error(`LLM stream failed`, error);
        throw error;
      }
      const detail = error instanceof Error ? error.message : String(error);
      const wrapped = new LlmServiceError(
        `${this.config.provider} stream failed: ${detail}`
      );
      log.error(`LLM stream failed`, wrapped);
      throw wrapped;
    }

    const response = responseFromStream(state);
    if (
      request.fastMode === true &&
      response.usage.serviceTier &&
      !["fast", "priority"].includes(response.usage.serviceTier.toLowerCase())
    ) {
      log.warn(
        `Fast mode was requested from "${this.config.provider}", but the provider served tier "${response.usage.serviceTier}"`
      );
    }
    log.info(`Completed ${this.config.provider} completion`, {
      finishReason: response.finishReason,
      outputTokens: response.usage.outputTokens,
    });
    return response;
  }

  /**
   * @description Parameters the provider/model takes, by the names of {@link LlmRequest}
   * @summary The base service takes none; an adapter answers the ones its
   * protocol maps to wire fields for the model. The request builder omits
   * every parameter the answer leaves out.
   * @param {string} _model - model id being called.
   * @returns {string[]} the supported request parameter names.
   */
  supportedParameters(_model: string): string[] {
    return [];
  }

  /**
   * @description Build the provider wire body for a request
   * @summary Delegates to {@link buildOpenAiRequestBody} with the service's
   * resolved configuration. Subclasses may override to alter provider-specific
   * serialization.
   * @param {LlmRequest} request - the caller request.
   * @returns {Record<string, unknown>} the JSON-serializable body.
   * @protected
   */
  protected buildRequestBody(request: LlmRequest): Record<string, unknown> {
    return buildOpenAiRequestBody(this.config, request);
  }

  /**
   * @description Close the provider client and shut the service down
   * @summary Calls the client's optional `close()` when a client exists, then
   * delegates to the inherited shutdown so decaf releases context and
   * resources. Safe to call when the service was never booted.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>} resolves when the client and service are shut
   * down.
   */
  override async shutdown(...args: MaybeContextualArg<any>): Promise<void> {
    if (this._client) {
      await this.client.close?.();
    }
    await super.shutdown(...args);
  }
}

/**
 * @description Whether a value is a {@link BaseLlmService}
 * @summary Instanceof guard across every provider service; useful for
 * narrowing capability values resolved from the harness registry.
 * @param {unknown} value - the value to inspect.
 * @returns {boolean} true when the value is a BaseLlmService instance.
 * @function isLlmService
 * @category Llm
 */
export function isLlmService(value: unknown): value is BaseLlmService {
  return value instanceof BaseLlmService;
}
