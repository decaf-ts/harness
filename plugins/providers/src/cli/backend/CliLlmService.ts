import type {
  BaseLlmService,
  LlmChunkHandler,
  LlmClient,
  LlmCore,
  LlmRequest,
  LlmResponse,
  LlmServiceConfig,
} from "@decaf-ts/harness/llm";
import type { CliService } from "./CliService";
import { notMade } from "./not-made";
import { cliProviderId } from "./provider-id";

/** Constructor of the service that answers for one CLI. */
export type CliLlmServiceClass = new () => BaseLlmService;

/**
 * @description Build the model service that answers a chat through a CLI
 * @summary The class extends the `BaseLlmService` of the host, received at runtime, because a value
 * import of `@decaf-ts/harness` does not resolve from a built plugin. It replaces `stream` whole:
 * the one of the base sends a request to an address, and a CLI has none.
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
      void [request, onChunk, args, host];
      throw notMade("The conversation with a CLI");
    }
  };
}
