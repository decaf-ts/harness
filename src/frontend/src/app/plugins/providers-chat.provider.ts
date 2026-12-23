/**
 * @module app/plugins/providers-chat.provider
 * @description The providers plugin's side of the chat and of the preferences.
 * @summary Answers `HARNESS_PROVIDERS_API` with the transport of the plugin.
 */
import { inject, type Provider } from '@angular/core';
import { HARNESS_PROVIDERS_API, type HarnessProvidersApi } from '@harness/ui';
import { PROVIDERS_TRANSPORT, type ProvidersTransport } from '@decaf-ts/harness-providers/ui/shell';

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
 * @description Provider of `HARNESS_PROVIDERS_API` for the application
 * @return {Provider} the factory over `PROVIDERS_TRANSPORT`.
 * @function provideProvidersChat
 */
export function provideProvidersChat(): Provider {
  return {
    provide: HARNESS_PROVIDERS_API,
    useFactory: () => providersApiOf(inject(PROVIDERS_TRANSPORT)),
  };
}
