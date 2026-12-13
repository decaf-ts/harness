import "reflect-metadata";
import { service } from "@decaf-ts/core";
import {
  BaseLlmService,
  DeepSeekHttpClient,
  resolveLlmConfig,
  type LlmClient,
  type LlmProvider,
  type LlmServiceConfig,
} from "./LlmService";

const GENERIC_PROVIDER_ID = "openai-compatible";

/**
 * @description Generic OpenAI-compatible provider service
 * @summary Fallback service for user-registered custom providers that do not
 * ship a constructor of their own. The provider id, base URL, model, and
 * credential reference all arrive in the resolved {@link LlmServiceConfig}, so
 * the service is transport-only and carries no provider-specific behavior.
 * `@ai-sdk` stays behind the LLM client seam; this class only wires the
 * existing {@link DeepSeekHttpClient}.
 * @class OpenAiCompatibleLlmService
 * @category Llm
 * @extends {BaseLlmService}
 */
@service("harness-llm-openai-compatible")
export class OpenAiCompatibleLlmService extends BaseLlmService {
  protected readonly providerId: LlmProvider = GENERIC_PROVIDER_ID;

  /**
   * @description Resolve the effective configuration for the requested provider
   * @summary Prefers the provider id carried by the explicit configuration so a
   * dynamically registered provider keeps its own identity and defaults.
   * @param {LlmServiceConfig} [explicit] - optional explicit configuration.
   * @return {LlmServiceConfig} the resolved configuration.
   * @method
   */
  protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
    const provider = (explicit?.provider ?? this.providerId) as LlmProvider;
    const resolved = resolveLlmConfig(provider, explicit);
    return {
      ...resolved,
      provider,
      baseUrl: resolved.baseUrl,
      model: resolved.model,
      credentialProvider: explicit?.credentialProvider ?? resolved.credentialProvider,
    };
  }

  /**
   * @description Build the OpenAI-compatible streaming client
   * @param {LlmServiceConfig} config - the resolved provider configuration.
   * @return {LlmClient} the streaming client.
   * @method
   */
  protected createClient(config: LlmServiceConfig): LlmClient {
    return new DeepSeekHttpClient(config);
  }
}
