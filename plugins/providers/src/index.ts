/**
 * @module harness-providers
 * @description The user's LLM providers for the decaf harness
 * @summary Owns everything about them: the stored {@link CustomProvider} and
 * {@link ProviderDefault} rows, the LLM adapters that run them, the `/providers`
 * REST routes and the settings screen (`src/ui`). The CLIs installed on this computer are a
 * second entry, in `src/cli`. The package entry exports the shared contracts and the two
 * registrations, `providersBundle` and `cliBundle`.
 * @category Plugins
 */
import "reflect-metadata";
import type {
  HarnessBundle,
  HarnessBundleContext,
  ProvidersBundleContext,
} from "./shared/contracts";
import { cliBundle } from "./cli";

export * from "./shared";
export { cliBundle };

/**
 * @description Plugin bundle for user-managed LLM providers
 * @summary On a real server context, loads the backend module and registers the
 * plugin-owned provider settings and default-selection models, the `/providers`
 * controller, and every persisted enabled custom provider. The backend import is
 * dynamic so a host without a server surface never loads Nest or the service.
 * Every registration is a reversible effect.
 * @const providersBundle
 * @category Providers
 */
export const providersBundle: HarnessBundle = {
  name: "providers",
  register(ctx: HarnessBundleContext): void | Promise<void> {
    const backend = ctx as ProvidersBundleContext;
    if (typeof backend.registerModel !== "function") return;
    return import("./backend/index").then((backendModule) =>
      backendModule.registerProvidersBackend(ctx, backend)
    );
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @category Providers
 */
export const bundles = [providersBundle, cliBundle];

/**
 * @description Default export of the single providers bundle
 * @category Providers
 */
export default providersBundle;
