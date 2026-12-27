/**
 * @module harness-core/ui/preferences/harness-providers-api
 * @description What the chat and the preferences ask about the AI providers.
 * @summary The core never imports a plugin: the application answers this contract with the transport
 * of the providers plugin.
 */
import { InjectionToken } from "@angular/core";
import type { LlmProviderDescriptor } from "@decaf-ts/harness/shared";

/**
 * @description Provider calls used by the workspace page and by the preferences
 * @interface HarnessProvidersApi
 * @memberOf module:harness-core/ui/preferences/harness-providers-api
 */
export interface HarnessProvidersApi {
  /** Read the configured LLM provider catalogue. */
  aiProviders(): Promise<LlmProviderDescriptor[]>;
  /** Read the default provider/model; `null` when none is stored. Rejects when it cannot be read. */
  providerDefault(): Promise<{ provider: string; model: string } | null>;
  /** Persist the default provider/model. */
  setProviderDefault(
    provider: string,
    model?: string
  ): Promise<{ provider: string; model?: string }>;
}

/** Injection token of the providers contract. */
export const HARNESS_PROVIDERS_API = new InjectionToken<HarnessProvidersApi>(
  "HARNESS_PROVIDERS_API"
);
