import { LlmServiceError } from "../../../shared/errors";
import type {
  LlmClient,
  LlmClientStreamOptions,
  LlmOfflineResponse,
  LlmServiceConfig,
} from "./interfaces";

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
