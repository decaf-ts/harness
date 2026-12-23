import type { LlmCredentialResolver } from "./types";

let defaultLlmCredentialResolver: LlmCredentialResolver | undefined;

/**
 * @description Register the process-wide fallback resolver used when an LLM
 * provider is configured with a `${credential:...}` reference and the explicit
 * configuration does not carry a resolver.
 * @summary Bootstrap registers the scoped resolver so references consult the
 * credential-binding hierarchy. Passing `undefined` clears the fallback.
 * @param {(LlmCredentialResolver|undefined)} resolver - resolver to register,
 * or `undefined` to clear it.
 * @returns {void}
 * @function setDefaultLlmCredentialResolver
 * @memberOf module:harness
 */
export function setDefaultLlmCredentialResolver(
  resolver: LlmCredentialResolver | undefined
): void {
  defaultLlmCredentialResolver = resolver;
}

/**
 * @description Get the process-wide fallback LLM credential resolver.
 * @returns {(LlmCredentialResolver|undefined)} the registered resolver, or
 * `undefined` when none is set.
 * @function getDefaultLlmCredentialResolver
 * @memberOf module:harness
 */
export function getDefaultLlmCredentialResolver():
  | LlmCredentialResolver
  | undefined {
  return defaultLlmCredentialResolver;
}

/**
 * @description Clear the process-wide fallback resolver.
 * @returns {void}
 * @function clearDefaultLlmCredentialResolver
 * @memberOf module:harness
 */
export function clearDefaultLlmCredentialResolver(): void {
  defaultLlmCredentialResolver = undefined;
}
