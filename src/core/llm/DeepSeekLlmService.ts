import "reflect-metadata";
import { service } from "@decaf-ts/core";
import {
  BaseLlmService,
  DeepSeekHttpClient,
  DEFAULT_LLM_MODELS,
  resolveLlmConfig,
  type LlmClient,
  type LlmProvider,
  type LlmServiceConfig,
} from "./LlmService.js";

/**
 * @description DeepSeek-backed LLM provider service
 * @summary Decaf service `harness-llm-deepseek`. Implements the OpenAI-compatible
 * streaming contract against the DeepSeek endpoint through
 * {@link DeepSeekHttpClient}, including reasoning content, prefix completion,
 * logprobs, and FIM. The API key is resolved from explicit configuration or the
 * environment and is never logged.
 * @class DeepSeekLlmService
 * @category Llm
 * @extends {BaseLlmService}
 */
@service("harness-llm-deepseek")
export class DeepSeekLlmService extends BaseLlmService {
  /**
   * @description Provider identifier reported by this service
   * @type {LlmProvider}
   * @readonly
   */
  protected readonly providerId: LlmProvider = "deepseek";

  /**
   * @description Resolve the effective DeepSeek configuration
   * @summary Merges explicit configuration with environment values and provider
   * defaults, forces the `deepseek` provider, and falls back to the default
   * DeepSeek model when no model is configured.
   * @param {LlmServiceConfig} [explicit] - optional explicit configuration.
   * @return {LlmServiceConfig} the resolved configuration.
   * @method
   */
  protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
    const resolved = resolveLlmConfig("deepseek", explicit);
    return {
      ...resolved,
      provider: "deepseek",
      model: resolved.model || DEFAULT_LLM_MODELS.deepseek,
    };
  }

  /**
   * @description Build the DeepSeek HTTP streaming client
   * @param {LlmServiceConfig} config - the resolved provider configuration.
   * @return {LlmClient} a client that streams SSE frames from DeepSeek.
   * @method
   */
  protected createClient(config: LlmServiceConfig): LlmClient {
    return new DeepSeekHttpClient(config);
  }
}
