import type {
  BaseLlmService,
  LlmClient,
  LlmCore,
  LlmServiceConfig,
} from "@decaf-ts/harness/llm";

/** Constructor of an LLM adapter; every call gives an instance of its own. */
export type ProviderAdapter = new () => BaseLlmService;

/**
 * @description The adapters of the plugin
 * @interface ProviderAdapters
 * @category Providers
 */
export interface ProviderAdapters {
  /** Serves any provider that speaks the OpenAI chat completions protocol. */
  OpenAiCompatibleLlmService: ProviderAdapter;
  /** The same protocol, with the DeepSeek key checked before it is sent. */
  DeepSeekLlmService: ProviderAdapter;
}

const PLACEHOLDER_KEYS: ReadonlySet<string> = new Set([
  "undefined",
  "null",
  "changeme",
  "change-me",
  "replaceme",
  "your-api-key",
  "<your-api-key>",
]);

/**
 * @description Clean a DeepSeek API key
 * @param {unknown} value - the candidate key.
 * @return {string | undefined} the trimmed key, or `undefined` for blank text,
 * placeholder text or a value with white space inside.
 * @function normalizeDeepSeekApiKey
 * @category Providers
 */
export function normalizeDeepSeekApiKey(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const key = value.trim();
  if (!key || PLACEHOLDER_KEYS.has(key.toLowerCase()) || /\s/.test(key)) {
    return undefined;
  }
  return key;
}

/**
 * @description Build the plugin's LLM adapters on the host's core module
 * @summary The classes extend the `BaseLlmService` of the host, received at
 * runtime as `BundleContext.llmCore`: a value import of `@decaf-ts/harness` does
 * not resolve from a built plugin. They have no default address, model or key,
 * and are not decaf `@service` classes, which would share one instance between
 * providers.
 * @param {LlmCore} core - the host's `@decaf-ts/harness/llm` module.
 * @return {ProviderAdapters} the adapter constructors.
 * @function createProviderAdapters
 * @category Providers
 */
export function createProviderAdapters(core: LlmCore): ProviderAdapters {
  class OpenAiCompatibleLlmService extends core.BaseLlmService {
    protected readonly providerId: string = "openai-compatible";

    protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
      return core.resolveLlmConfig(
        explicit?.provider ?? this.providerId,
        explicit
      );
    }

    protected createClient(config: LlmServiceConfig): LlmClient {
      return new core.ChatCompletionsClient(config);
    }
  }

  class DeepSeekLlmService extends OpenAiCompatibleLlmService {
    protected override readonly providerId: string = "deepseek";

    protected override resolveConfig(
      explicit?: LlmServiceConfig
    ): LlmServiceConfig {
      const config = super.resolveConfig(explicit);
      if (!config.apiKey || core.containsCredentialReference(config.apiKey)) {
        return config;
      }
      return { ...config, apiKey: this.validateResolvedCredential(config.apiKey) };
    }

    protected override validateResolvedCredential(value: string): string {
      const key = normalizeDeepSeekApiKey(value);
      if (!key) {
        throw new core.LlmServiceError(
          "The DeepSeek API key is invalid; expected a non-empty token without whitespace or placeholder text"
        );
      }
      return key;
    }
  }

  return { OpenAiCompatibleLlmService, DeepSeekLlmService };
}
