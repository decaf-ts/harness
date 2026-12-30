/**
 * @module harness/llm/providerOwnTools
 * @description The one test of whether a provider runs its own tools (a CLI program).
 */
import { Service } from "@decaf-ts/core";

interface ProviderOwnToolsLookup {
  providerDescriptor?: (id: string) =>
    | { ownTools?: boolean; hostTools?: boolean }
    | undefined;
}

/**
 * @description Whether the descriptor of a provider in the given LLM service says it runs its own tools
 * @param {unknown} llm - the LLM service (or any holder of `providerDescriptor`).
 * @param {string | undefined} provider - the provider id.
 * @returns {boolean} true when the descriptor carries `ownTools: true`.
 * @category LLM
 */
export function providerOwnTools(
  llm: unknown,
  provider: string | undefined
): boolean {
  if (typeof provider !== "string" || !provider) return false;
  try {
    return (
      (llm as ProviderOwnToolsLookup | undefined)?.providerDescriptor?.(
        provider
      )?.ownTools === true
    );
  } catch {
    return false;
  }
}

/**
 * @description Whether the registered core LLM service says the provider runs its own tools
 * @param {string | undefined} provider - the provider id.
 * @returns {boolean} true when the descriptor of `harness-llm` carries `ownTools: true`.
 * @category LLM
 */
export function coreProviderOwnTools(provider: string | undefined): boolean {
  if (typeof provider !== "string" || !provider) return false;
  let llm: unknown;
  try {
    llm = Service.get<any>("harness-llm");
  } catch {
    return false;
  }
  return providerOwnTools(llm, provider);
}

/**
 * @description Whether the descriptor of a provider in the given LLM service says it can call tools of the harness in the same process
 * @param {unknown} llm - the LLM service (or any holder of `providerDescriptor`).
 * @param {string | undefined} provider - the provider id.
 * @returns {boolean} true when the descriptor carries `hostTools: true`.
 * @category LLM
 */
export function providerHostTools(
  llm: unknown,
  provider: string | undefined
): boolean {
  if (typeof provider !== "string" || !provider) return false;
  try {
    return (
      (llm as ProviderOwnToolsLookup | undefined)?.providerDescriptor?.(
        provider
      )?.hostTools === true
    );
  } catch {
    return false;
  }
}

/**
 * @description Whether the registered core LLM service says the provider can call tools of the harness in the same process
 * @param {string | undefined} provider - the provider id.
 * @returns {boolean} true when the descriptor of `harness-llm` carries `hostTools: true`.
 * @category LLM
 */
export function coreProviderHostTools(provider: string | undefined): boolean {
  if (typeof provider !== "string" || !provider) return false;
  let llm: unknown;
  try {
    llm = Service.get<any>("harness-llm");
  } catch {
    return false;
  }
  return providerHostTools(llm, provider);
}
