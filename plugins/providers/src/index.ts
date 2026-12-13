import "reflect-metadata";
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";

/**
 * @description Register one contribution and record its disposer on the bundle
 * @summary Prefers the context's `registerContribution` hook, falling back to
 * the shared `contributions` registry with the bundle's `pluginId`. The
 * returned disposer is registered via `ctx.effect` so it is unwound with the
 * bundle.
 * @param {HarnessBundleContext} ctx - the bundle context to contribute through.
 * @param {PluginContributionLike} contribution - the contribution to register.
 * @return {void}
 * @throws {Error} when the context exposes no way to register contributions.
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
  throw new Error(
    "providers plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Contribution id of the providers page
 * @const PROVIDERS_PAGE_ID
 * @category Providers
 */
export const PROVIDERS_PAGE_ID = "providers";

/**
 * @description Plugin bundle that contributes the model-providers page
 * @summary Registers a `page` contribution (`id: "providers"`, path
 * `/providers`) rendered by the `HarnessProvidersPage` component.
 * @const providersBundle
 * @category Providers
 */
export const providersBundle: HarnessBundle = {
  name: "providers",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "page",
      id: PROVIDERS_PAGE_ID,
      path: "/providers",
      title: "Providers",
      description: "Configure LLM providers, models, and credentials.",
      component: "HarnessProvidersPage",
      order: 20,
    });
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
