import type { ModlensVisionProvider } from "../../shared/contracts.js";
import { ModlensConfigurationError } from "../../shared/errors.js";
import { anthropicApiProvider } from "./anthropicApi.js";
import { antigravityCliProvider } from "./antigravity.js";
import { claudeCliProvider } from "./claudeCli.js";
import { geminiApiProvider } from "./geminiApi.js";
import { openaiCompatProvider } from "./openaiCompat.js";

const PROVIDERS: Record<string, ModlensVisionProvider> = {
  "antigravity-cli": antigravityCliProvider,
  antigravity: antigravityCliProvider,
  agy: antigravityCliProvider,
  "gemini-api": geminiApiProvider,
  gemini: geminiApiProvider,
  openai: openaiCompatProvider,
  "openai-compat": openaiCompatProvider,
  anthropic: anthropicApiProvider,
  claude: anthropicApiProvider,
  "claude-cli": claudeCliProvider,
  "claude-code": claudeCliProvider,
};

/**
 * @description Resolve a provider name or alias to its implementation
 * @summary Accepts aliases such as `gemini`, `claude`, `antigravity` and
 * `claude-code`. Unknown names throw instead of silently picking a provider.
 * @param {string} [providerName="antigravity-cli"] - provider name or alias.
 * @returns {ModlensVisionProvider} the provider implementation.
 * @throws {ModlensConfigurationError} when the name is unsupported.
 * @function resolveProvider
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function resolveProvider(
  providerName = "antigravity-cli"
): ModlensVisionProvider {
  const normalized = providerName.trim().toLowerCase();
  const provider = Object.hasOwn(PROVIDERS, normalized)
    ? PROVIDERS[normalized]
    : undefined;

  if (!provider) {
    throw new ModlensConfigurationError(
      `Unsupported provider: ${providerName}. Available: ${listProviders().join(", ")}`
    );
  }

  return provider;
}

/**
 * @description List every accepted provider alias and its canonical name
 * @returns {Record<string, string>} alias-to-canonical-name map.
 * @function providerAliases
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function providerAliases(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(PROVIDERS).map(([alias, provider]) => [alias, provider.name])
  );
}

/**
 * @description List the canonical provider names
 * @summary De-duplicated across aliases; used in error messages and
 * configuration diagnostics.
 * @returns {string[]} canonical provider names.
 * @function listProviders
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function listProviders(): string[] {
  return [...new Set(Object.values(PROVIDERS).map((provider) => provider.name))];
}

export {
  anthropicApiProvider,
  antigravityCliProvider,
  claudeCliProvider,
  geminiApiProvider,
  openaiCompatProvider,
};
