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
 * @category Cost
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
    "cost plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Contribution id of the usage and cost page
 * @const USAGE_PAGE_ID
 * @category Cost
 */
export const USAGE_PAGE_ID = "usage";

/**
 * @description Plugin bundle that contributes the usage and cost page
 * @summary Registers a `page` contribution (`id: "usage"`, path `/usage`)
 * rendered by the `HarnessUsagePage` component.
 * @const costBundle
 * @category Cost
 */
export const costBundle: HarnessBundle = {
  name: "cost",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "page",
      id: USAGE_PAGE_ID,
      path: "/usage",
      title: "Usage & Cost",
      component: "HarnessUsagePage",
      order: 40,
    });
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @category Cost
 */
export const bundles = [costBundle];

/**
 * @description Default export of the single cost bundle
 * @category Cost
 */
export default costBundle;
