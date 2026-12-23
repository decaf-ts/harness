/**
 * @module harness-providers/ui/shell
 * @description What the application needs from the providers plugin at start
 * (`@decaf-ts/harness-providers/ui/shell`).
 * @summary The full entry (`/ui`) carries the settings screen; anything imported statically from it
 * lands in the first load of the client. Nothing here may import a component or, but by a dynamic `import()`, the layout model.
 */
export { ProvidersClient } from "./transport/providers.client";
export type { ProvidersClientOptions } from "./transport/providers.client";
export { PROVIDERS_TRANSPORT } from "./transport/providers.transport";
export type { ProvidersTransport } from "./transport/providers.transport";
export { ProvidersSettingsPanel } from "./panels";
export { provideHarnessProviders, providersApiOf } from "./provide";
