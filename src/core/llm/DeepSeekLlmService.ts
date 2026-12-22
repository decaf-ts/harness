import "reflect-metadata";
import { service } from "@decaf-ts/core";
import { LlmServiceError } from "../../shared/errors";
import { containsCredentialReference } from "../credentials";
import {
  BaseLlmService,
  DeepSeekHttpClient,
  DEFAULT_LLM_MODELS,
  resolveLlmConfig,
  type LlmClient,
  type LlmProvider,
  type LlmServiceConfig,
} from "./LlmService";

export const DEEPSEEK_API_KEY_ENV = "DEEPSEEK_API_KEY";

const INVALID_API_KEY_PLACEHOLDERS: ReadonlySet<string> = new Set([
  "undefined",
  "null",
  "changeme",
  "change-me",
  "replaceme",
  "your-api-key",
  "<your-api-key>",
]);

export function normalizeDeepSeekApiKey(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  if (INVALID_API_KEY_PLACEHOLDERS.has(trimmed.toLowerCase())) return undefined;
  if (/\s/.test(trimmed)) return undefined;
  return trimmed;
}

export function resolveDeepSeekApiKey(
  explicit?: string,
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  const candidates: Array<{ source: string; value: unknown }> = [
    { source: "the llm.apiKey setting", value: explicit },
    { source: DEEPSEEK_API_KEY_ENV, value: env[DEEPSEEK_API_KEY_ENV] },
  ];
  for (const { source, value } of candidates) {
    if (typeof value !== "string" || value.trim().length === 0) continue;
    const normalized = normalizeDeepSeekApiKey(value);
    if (!normalized) {
      throw new LlmServiceError(
        `DeepSeek API key from ${source} is invalid; expected a non-empty token without whitespace or placeholder text`
      );
    }
    return normalized;
  }
  return undefined;
}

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
    const apiKey = containsCredentialReference(resolved.apiKey)
      ? resolved.apiKey
      : resolveDeepSeekApiKey(
          resolved.apiKey,
          resolved.noEnvironmentKey ? {} : process.env
        );
    return {
      ...resolved,
      provider: "deepseek",
      model: resolved.model || DEFAULT_LLM_MODELS.deepseek,
      apiKey,
      credentialProvider: explicit?.credentialProvider ?? resolved.credentialProvider,
    };
  }

  protected override validateResolvedCredential(value: string): string {
    const normalized = resolveDeepSeekApiKey(value);
    if (!normalized) {
      throw new LlmServiceError(
        "DeepSeek API key resolved from a credential reference is invalid"
      );
    }
    return normalized;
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
