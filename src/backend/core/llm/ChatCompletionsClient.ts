import { LlmServiceError } from "../../../shared/errors";
import { DEFAULT_CHAT_PATH } from "./constants";
import type {
  LlmClient,
  LlmClientStreamOptions,
  LlmServiceConfig,
} from "./interfaces";
import { parseSseBody } from "./stream";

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
