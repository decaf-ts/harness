import { Context } from "@decaf-ts/core";
import { Environment } from "@decaf-ts/logging";
import {
  getDefaultLlmCredentialResolver,
  type LlmCredentialResolver,
} from "../credentials";
import {
  DEFAULT_CHAT_PATH,
  DEFAULT_FIM_PATH,
  DEFAULT_LLM_TIMEOUT_MS,
  MOCK_LLM_BASE_URL,
  MOCK_LLM_MODEL,
} from "./constants";
import type { LlmServiceConfig } from "./interfaces";
import type { LlmProvider } from "./types";

/**
 * @description Accumulated process-wide LLM configuration
 * @summary Reads the `HARNESS__LLM__*` group into `harness.llm` and the legacy
 * `LLM__*` group into `llm`, with empty strings and the `custom` provider as
 * defaults. {@link resolveLlmConfig} and {@link resolveConfiguredLlmProvider}
 * read it; it is intentionally not typed as mutable configuration.
 * @const LlmEnvironment
 * @category Llm
 */
export const LlmEnvironment = Environment.accumulate({
  harness: {
    llm: {
      provider: "custom" as LlmProvider,
      baseUrl: "",
      apiKey: "",
      model: "",
      timeoutMs: 60_000,
    },
  },
  llm: {
    baseUrl: "",
    apiKey: "",
    model: "",
  },
});

function envString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function envNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function envProvider(value: unknown): LlmProvider | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

/**
 * @description Whether a value looks like an {@link LlmServiceConfig}
 * @summary A structural guard: any non-null object that is not a decaf
 * {@link Context} and owns at least one of `provider`, `model`, `baseUrl`, or
 * `responses`. It does not validate field types, so callers still rely on
 * {@link resolveLlmConfig} to fill and normalize the configuration.
 * @param {unknown} value - the candidate value.
 * @returns {boolean} true when the value is a configuration-like plain object.
 * @function isLlmConfigLike
 * @category Llm
 */
export function isLlmConfigLike(value: unknown): value is LlmServiceConfig {
  if (!value || typeof value !== "object" || value instanceof Context) {
    return false;
  }
  return (
    "provider" in value ||
    "model" in value ||
    "baseUrl" in value ||
    "responses" in value
  );
}

/**
 * @description Find the first configuration argument in a call site
 * @summary Scans the trailing decaf arguments of a service method and returns
 * the first value accepted by {@link isLlmConfigLike}. Returns `undefined`
 * when the call carries no explicit configuration.
 * @param {Array<unknown>} args - the contextual arguments to scan.
 * @returns {LlmServiceConfig | undefined} the explicit configuration, if any.
 * @function findLlmConfig
 * @category Llm
 */
export function findLlmConfig(
  args: readonly unknown[]
): LlmServiceConfig | undefined {
  return args.find(isLlmConfigLike) as LlmServiceConfig | undefined;
}

export function resolveReferenceForProvider(
  resolver: LlmCredentialResolver,
  value: string,
  providerId?: string
): Promise<string> {
  if (providerId && typeof resolver.resolveForProvider === "function") {
    return resolver.resolveForProvider(value, providerId);
  }
  return resolver.resolve(value);
}

/** Whether two provider addresses are the same one, ignoring trailing slashes. */
export function sameAddress(left: string, right: string): boolean {
  const plain = (value: string): string => value.trim().replace(/\/+$/, "");
  return plain(left) === plain(right);
}

/**
 * @description Resolve a provider configuration from explicit values and the environment
 * @summary Applies a fixed precedence per field: the explicit configuration,
 * then `harness.llm`, then the legacy `llm` group. The environment address,
 * key and `harness.llm.model` belong only to the provider the environment
 * names. The environment key is used only when the resolved address is the
 * environment's own address: without a configured address, or with another one,
 * no key is taken from the environment. No vendor address, model or key
 * variable is a default; only `mock` has its own. `timeoutMs` is in
 * milliseconds, `chatPath`/`fimPath` default to {@link DEFAULT_CHAT_PATH} and
 * {@link DEFAULT_FIM_PATH}, and `responses`/`headers`/`fetch` are taken from
 * the explicit configuration only. `credentialResolver` falls back to the
 * process-wide resolver registered by `setDefaultLlmCredentialResolver`, which
 * bootstrap points at the scoped credential-binding hierarchy.
 * @param {LlmProvider} provider - the provider being resolved.
 * @param {Partial<LlmServiceConfig>} [explicit] - the caller-supplied configuration.
 * @returns {LlmServiceConfig} a fully populated configuration; it never throws.
 * @function resolveLlmConfig
 * @category Llm
 */
export function resolveLlmConfig(
  provider: LlmProvider,
  explicit?: Partial<LlmServiceConfig>
): LlmServiceConfig {
  const harness = LlmEnvironment.harness?.llm;
  const legacy = LlmEnvironment.llm;
  const named = resolveConfiguredLlmProvider() === provider;
  const environmentUrl = named
    ? envString(harness?.baseUrl) ?? envString(legacy?.baseUrl)
    : undefined;
  const baseUrl =
    envString(explicit?.baseUrl) ??
    environmentUrl ??
    (provider === "mock" ? MOCK_LLM_BASE_URL : "");
  const environmentKey =
    environmentUrl &&
    !explicit?.noEnvironmentKey &&
    sameAddress(baseUrl, environmentUrl)
      ? envString(harness?.apiKey) ?? envString(legacy?.apiKey)
      : undefined;
  return {
    provider,
    baseUrl,
    apiKey: envString(explicit?.apiKey) ?? environmentKey,
    ...(explicit?.noEnvironmentKey ? { noEnvironmentKey: true } : {}),
    ...(explicit?.addressCurrent ? { addressCurrent: explicit.addressCurrent } : {}),
    ...(explicit?.modelSettings ? { modelSettings: explicit.modelSettings } : {}),
    model:
      envString(explicit?.model) ??
      (named ? envString(harness?.model) : undefined) ??
      envString(legacy?.model) ??
      (provider === "mock" ? MOCK_LLM_MODEL : ""),
    timeoutMs:
      envNumber(explicit?.timeoutMs) ??
      envNumber(harness?.timeoutMs) ??
      DEFAULT_LLM_TIMEOUT_MS,
    headers: explicit?.headers,
    fetch: explicit?.fetch,
    chatPath: explicit?.chatPath ?? DEFAULT_CHAT_PATH,
    fimPath: explicit?.fimPath ?? DEFAULT_FIM_PATH,
    responses: explicit?.responses,
    credentialResolver:
      explicit?.credentialResolver ?? getDefaultLlmCredentialResolver(),
    credentialProvider: explicit?.credentialProvider,
  };
}

/**
 * @description Provider named by the environment
 * @summary Reads `harness.llm.provider`; without one it is `custom`, which has
 * no address until `HARNESS__LLM__BASE_URL` gives it one.
 * @returns {LlmProvider} the configured provider identifier.
 * @function resolveConfiguredLlmProvider
 * @category Llm
 */
export function resolveConfiguredLlmProvider(): LlmProvider {
  return envProvider(LlmEnvironment.harness?.llm?.provider) ?? "custom";
}
