/**
 * @module harness-providers/ui/provide
 * @description The one provider the application adds for the providers plugin.
 * @summary Answers `HARNESS_PROVIDERS_API` with the transport of the plugin: the chat, the preferences and
 * the Git and Workspace sections ask it from outside the injector of the plugin.
 */
import { type EnvironmentProviders, inject, makeEnvironmentProviders } from "@angular/core";
import { HARNESS_PROVIDERS_API, type HarnessProvidersApi } from "@decaf-ts/harness-core/ui/common";
import { PROVIDERS_TRANSPORT, type ProvidersTransport } from "./transport/providers.transport";

/**
 * @description The providers contract of the core over a transport of the plugin
 * @param {ProvidersTransport} transport - requests of the providers plugin.
 * @return {HarnessProvidersApi} the three calls; a refused request rejects, as with the plugin off.
 * @function providersApiOf
 */
export function providersApiOf(transport: ProvidersTransport): HarnessProvidersApi {
  return {
    aiProviders: () => transport.available(),
    providerDefault: async () => {
      const stored = await transport.getDefault();
      return stored ? { provider: stored.provider, model: stored.model } : null;
    },
    setProviderDefault: (provider, model) => transport.setDefault(provider, model),
  };
}

/**
 * @description Answers the providers contract of the core; the rest of the plugin is `ProvidersPlugin`
 * @returns {EnvironmentProviders} the providers.
 * @function provideHarnessProviders
 */
export function provideHarnessProviders(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: HARNESS_PROVIDERS_API, useFactory: () => providersApiOf(inject(PROVIDERS_TRANSPORT)) }]);
}
