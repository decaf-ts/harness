import { BaseError } from "@decaf-ts/db-decorators";
import type {
  BaseLlmService,
  LlmChunkHandler,
  LlmClient,
  LlmCore,
  LlmRequest,
  LlmResponse,
  LlmServiceConfig,
} from "@decaf-ts/harness/llm";
import { randomUUID } from "node:crypto";
import type { CliService } from "./CliService";
import { notMade } from "./not-made";
import { cliProviderId } from "../shared/provider-id";

/** Constructor of the service that answers for one CLI. */
export type CliLlmServiceClass = new () => BaseLlmService;

/**
 * @description Build the model service that answers a chat through a CLI
 * @summary The class extends the `BaseLlmService` of the host, received at runtime, because a value
 * import of `@decaf-ts/harness` does not resolve from a built plugin. It replaces `stream` whole:
 * the one of the base sends a request to an address, and a CLI has none. Its `stream` gives the text
 * and the reasoning in parts, then the tokens, with input, output, cache read and cache write apart.
 * It never gives a tool call: the tools run inside the program. An error after something was shown,
 * or after a stop, has `noFallback`, so the routing chain does not send the message again.
 * @param {LlmCore} core - the host's `@decaf-ts/harness/llm` module.
 * @param {string} cli - id of the CLI.
 * @param {CliService} host - the entry of the CLIs, whose `conversations.turn` answers.
 * @return {CliLlmServiceClass} the constructor of the service.
 * @function createCliLlmService
 * @category Providers
 */
export function createCliLlmService(
  core: LlmCore,
  cli: string,
  host: CliService
): CliLlmServiceClass {
  return class CliLlmService extends core.BaseLlmService {
    protected readonly providerId: string = cliProviderId(cli);

    /** A CLI has neither address nor key. */
    protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
      return { baseUrl: "", ...explicit, provider: this.providerId, model: explicit?.model ?? "" };
    }

    protected createClient(): LlmClient {
      return {
        provider: this.providerId,
        stream: () => {
          throw notMade("A direct request to a CLI");
        },
      };
    }

    override async stream(
      request: LlmRequest,
      onChunk: LlmChunkHandler,
      ...args: any[]
    ): Promise<LlmResponse> {
      if (request.signal?.aborted) {
        throw new core.LlmServiceError("LLM request was aborted before it started");
      }
      const emit = async (chunk: Parameters<LlmChunkHandler>[0]): Promise<void> => {
        await onChunk(chunk);
        await this.bus.dispatch(core.LLM_STREAM_CHANNEL, chunk, ...args);
      };
      let content = "";
      let reasoning = "";
      let usage: LlmResponse["usage"] = { inputTokens: 0, outputTokens: 0 };
      try {
        for await (const part of host.conversations.turn(cli, request, ...args)) {
          if (part.type === "text") {
            content += part.text;
            await emit({ type: "text-delta", text: part.text });
          } else if (part.type === "reasoning") {
            reasoning += part.text;
            await emit({ type: "reasoning-delta", text: part.text });
          } else if (part.type === "usage") {
            const { type, ...tokens } = part;
            void type;
            usage = {
              ...tokens,
              totalTokens:
                tokens.inputTokens +
                tokens.outputTokens +
                tokens.cacheReadTokens +
                tokens.cacheWriteTokens,
            };
          }
        }
        await emit({ type: "usage", usage });
        await emit({ type: "finish", reason: "stop" });
      } catch (error: unknown) {
        const failure =
          error instanceof BaseError
            ? error
            : new core.LlmServiceError(error instanceof Error ? error.message : String(error));
        const shown = (error as { noFallback?: boolean }).noFallback;
        if (shown || request.signal?.aborted) Object.assign(failure, { noFallback: true });
        throw failure;
      }
      return {
        message: {
          id: `assistant-${randomUUID()}`,
          role: "assistant",
          content,
          ...(reasoning ? { reasoningContent: reasoning } : {}),
        },
        usage,
        finishReason: "stop",
        logprobs: [],
      };
    }
  };
}
