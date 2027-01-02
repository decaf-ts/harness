import type { LlmCredentialResolver, LlmCredentialScope } from "../credentials";
import type { LlmModelSettings } from "../../../shared/llm/decorators";
import type { LlmMessage } from "../../../shared/session/models";
import type { LlmFinishReason, LlmProvider } from "./types";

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
