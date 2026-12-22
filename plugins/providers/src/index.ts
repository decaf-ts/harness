/**
 * @module harness-providers
 * @description The user's LLM providers for the decaf harness
 * @summary Owns everything about them: the stored {@link CustomProvider} and
 * {@link ProviderDefault} rows, the LLM adapters that run them, the `/providers`
 * REST routes and the settings screen (`src/ui`). The package entry exports the
 * shared contracts and the `providersBundle` registration.
 * @category Plugins
 */
import "reflect-metadata";
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
  ProvidersBundleContext,
} from "./shared/contracts";
import { ProvidersError } from "./shared/errors";

export * from "./shared";

/**
 * @description Register one contribution and record its disposer on the bundle
 * @summary Prefers the context's `registerContribution` hook, falling back to
 * the shared `contributions` registry with the bundle's `pluginId`. The
 * returned disposer is registered via `ctx.effect` so it is unwound with the
 * bundle.
 * @param {HarnessBundleContext} ctx - the bundle context to contribute through.
 * @param {PluginContributionLike} contribution - the contribution to register.
 * @return {void}
 * @throws {ProvidersError} when the context exposes no way to register contributions.
 * @function contribute
 * @category Providers
 */
export function contribute(
  ctx: HarnessBundleContext,
  contribution: PluginContributionLike
): void {
  if (typeof ctx.registerContribution === "function") {
    ctx.effect(ctx.registerContribution(contribution));
    return;
  }
  if (ctx.contributions) {
    ctx.effect(
      ctx.contributions.register(contribution, { pluginId: ctx.pluginId })
    );
    return;
  }
  throw new ProvidersError(
    "providers plugin: the bundle context cannot register contributions",
    "ProviderRegistrationError",
    500
  );
}

/**
 * @description Contribution id of the providers page
 * @const PROVIDERS_PAGE_ID
 * @category Providers
 */
export const PROVIDERS_PAGE_ID = "providers";

/**
 * @description Plugin bundle for user-managed LLM providers
 * @summary Contributes the `/providers` page immediately, then, on a real
 * server context, loads the backend module and registers the plugin-owned
 * provider settings and default-selection models, the `/providers` controller,
 * and every persisted enabled custom provider. The backend import is dynamic so
 * a page-only host (or a unit test that only needs the contribution) never
 * loads Nest or the service. Every registration is a reversible effect.
 * @const providersBundle
 * @category Providers
 */
export const providersBundle: HarnessBundle = {
  name: "providers",
  register(ctx: HarnessBundleContext): void | Promise<void> {
    contribute(ctx, {
      kind: "page",
      id: PROVIDERS_PAGE_ID,
      path: "/providers",
      title: "Providers",
      description: "Configure LLM providers, models, and credentials.",
      component: "DcfHarnessProvidersPage",
      order: 20,
    });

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
export const bundles = [providersBundle];

/**
 * @description Default export of the single providers bundle
 * @category Providers
 */
export default providersBundle;
