/**
 * @module harness-providers/ui/transport/providers.transport
 * @description How the providers screen reaches the server.
 */
import { InjectionToken, inject } from "@angular/core";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";
import type {
  ProviderConnectionTestResult,
  ProviderDefaultView,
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
 * @description Requests of the providers screen
 * @interface ProvidersTransport
 * @category Providers
 */
export interface ProvidersTransport {
  /** The saved providers. */
  list(): Promise<ProviderSettingsView[]>;
  create(body: ProviderWriteRequest): Promise<ProviderSettingsView>;
  update(id: string, body: ProviderUpdateRequest): Promise<ProviderSettingsView>;
  remove(id: string): Promise<ProviderRemovalResult>;
  /** Asks a saved provider for its models with its own key. */
  test(id: string): Promise<ProviderConnectionTestResult>;
  /** Lists the models of the address in the form, saved or not. */
  models(body: ProviderModelsRequest): Promise<ProviderModelsResult>;
  getDefault(): Promise<ProviderDefaultView | undefined>;
  setDefault(provider: string, model: string): Promise<ProviderDefaultView>;
  /** Sessions that run on a provider, read before it is removed. */
  pinnedSessions(provider: ProviderSettingsView): Promise<ProviderPinnedSession[]>;
}

/**
 * @description The transport of the providers screen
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
      }),
  }
);
