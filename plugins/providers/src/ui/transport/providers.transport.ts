/**
 * @module harness-providers/ui/transport/providers.transport
 * @description How the providers screen reaches the server.
 */
import { InjectionToken, inject } from "@angular/core";
import type { LlmProviderDescriptor } from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { HARNESS_READS } from "@decaf-ts/harness-core/ui/shell";
import type {
  ProviderConnectionTestResult,
  ProviderDefaultView,
  ProviderModelTestResult,
  ProviderModelTestRequest,
  ProviderModelsRequest,
  ProviderModelsResult,
  ProviderPinnedSession,
  ProviderRemovalResult,
  ProviderSettingsView,
  ProviderUpdateRequest,
  ProviderWriteRequest,
} from "../../shared/contracts";
import { ProvidersClient } from "./providers.client";

/**
 * @description Requests of the providers plugin, for its screen and for the application
 * @interface ProvidersTransport
 * @category Providers
 */
export interface ProvidersTransport {
  /** The saved providers. */
  list(): Promise<ProviderSettingsView[]>;
  /**
   * The providers a chat can run on: the registered ones, the one of the operator and those of
   * other plugins. A route of the core, so it answers with this plugin off.
   */
  available(): Promise<LlmProviderDescriptor[]>;
  create(body: ProviderWriteRequest): Promise<ProviderSettingsView>;
  update(id: string, body: ProviderUpdateRequest): Promise<ProviderSettingsView>;
  remove(id: string): Promise<ProviderRemovalResult>;
  /** Asks a saved provider for its models with its own key. */
  test(id: string): Promise<ProviderConnectionTestResult>;
  /** Sends one minimal message to a model of a saved provider, on demand. */
  testModel(id: string, model: string): Promise<ProviderModelTestResult>;
  /** Sends one minimal message to a model with the values of the form, storing nothing. */
  testModelInForm(request: ProviderModelTestRequest): Promise<ProviderModelTestResult>;
  /** Lists the models of the address in the form, saved or not. */
  models(body: ProviderModelsRequest): Promise<ProviderModelsResult>;
  /** The default provider and model; `undefined` while no complete one is stored. */
  getDefault(): Promise<ProviderDefaultView | undefined>;
  /** Stores the default; without `model` the server takes the one of the provider. */
  setDefault(provider: string, model?: string): Promise<ProviderDefaultView>;
  /** Sessions that run on a provider, read before it is removed. */
  pinnedSessions(provider: ProviderSettingsView): Promise<ProviderPinnedSession[]>;
}

/**
 * @description The transport of the providers plugin
 * @summary `ProvidersClient` on the address and the token the application
 * already gives to the harness components; provide another one to replace it.
 * @const PROVIDERS_TRANSPORT
 */
export const PROVIDERS_TRANSPORT = new InjectionToken<ProvidersTransport>(
  "PROVIDERS_TRANSPORT",
  {
    providedIn: "root",
    factory: () =>
      new ProvidersClient(inject(HARNESS_UI_API_BASE), {
        token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.(),
        reads: inject(HARNESS_READS),
      }),
  }
);
