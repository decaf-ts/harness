import type {
  BaseLlmService,
  LlmClient,
  LlmCore,
  LlmRequest,
  LlmServiceConfig,
} from "@decaf-ts/harness/llm";
import { SdkClient, sdkSupportedParameters, type SdkProtocol } from "./llm/sdk-client";

/** Constructor of an LLM adapter; every call gives an instance of its own. */
export type ProviderAdapter = new () => BaseLlmService;

/**
 * @description Build the adapter of the `openai-completions` protocol
 * @summary It runs every provider the user registers, whatever its id: the
 * address, the model and the key come from the provider, and there is no default
 * for any of them. The class extends the `BaseLlmService` of the host, received at
 * runtime as `BundleContext.llmCore`, because a value import of `@decaf-ts/harness`
 * does not resolve from a built plugin. It is not a decaf `@service` class, which
 * would share one instance between providers.
 * @param {LlmCore} core - the host's `@decaf-ts/harness/llm` module.
 * @return {ProviderAdapter} the constructor of `ChatCompletionsLlmService`.
 * @function createChatCompletionsAdapter
 * @category Providers
 */
export function createChatCompletionsAdapter(core: LlmCore): ProviderAdapter {
  return class ChatCompletionsLlmService extends core.BaseLlmService {
    protected readonly providerId: string = "openai-completions";

    protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
      return core.resolveLlmConfig(
        explicit?.provider ?? this.providerId,
        explicit
      );
    }

    protected createClient(config: LlmServiceConfig): LlmClient {
      return new core.ChatCompletionsClient(config);
    }

    override supportedParameters(): string[] {
      return ["responseFormat", "seed", "frequencyPenalty", "presencePenalty"];
    }
  };
}

/**
 * @description Build an adapter of a protocol served by the AI SDK
 * @summary `openai-responses`, `anthropic-messages` or `google-generative-ai`. The service
 * takes the request whole: {@link SdkClient} turns it into the call of the SDK. Each call
 * returns a new class, so removing the adapter of one provider unbinds no other.
 * @param {LlmCore} core - the host's `@decaf-ts/harness/llm` module.
 * @param {SdkProtocol} protocol - the protocol of the provider.
 * @return {ProviderAdapter} the constructor of the service.
 * @function createSdkAdapter
 * @category Providers
 */
export function createSdkAdapter(core: LlmCore, protocol: SdkProtocol): ProviderAdapter {
  return class SdkLlmService extends core.BaseLlmService {
    protected readonly providerId: string = protocol;

    protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
      return core.resolveLlmConfig(explicit?.provider ?? this.providerId, explicit);
    }

    protected createClient(config: LlmServiceConfig): LlmClient {
      return new SdkClient(protocol, config, core);
    }

    protected override buildRequestBody(request: LlmRequest): Record<string, unknown> {
      return { request };
    }

    override supportedParameters(model: string): string[] {
      return sdkSupportedParameters(protocol, model);
    }
  };
}
