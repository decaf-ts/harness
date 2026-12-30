/**
 * @module harness-usage/backend/bundle
 * @description Registration of the usage plugin on the server.
 */
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "../shared/contracts";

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
 * @category Usage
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
    "usage plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Contribution id of the usage and cost page
 * @const USAGE_PAGE_ID
 * @category Usage
 */
export const USAGE_PAGE_ID = "usage";

/**
 * @description Usage-widget descriptors contributed by the usage plugin
 * @summary Open `usageWidget` contributions the client collects through
 * `byKind.usageWidget` to render extra breakdowns on the Usage & Cost screen.
 * @const USAGE_WIDGET_CONTRIBUTIONS
 * @category Usage
 */
export const USAGE_WIDGET_CONTRIBUTIONS: PluginContributionLike[] = [
  {
    kind: "usageWidget",
    id: "usage.by-model",
    label: "Spend by model",
    description: "Cost and token totals grouped by provider model.",
    order: 10,
  },
  {
    kind: "usageWidget",
    id: "usage.by-agent",
    label: "Spend by agent",
    description: "Cost and token totals grouped by agent or persona.",
    order: 20,
  },
];

/**
 * @description Plugin bundle that contributes the usage and cost page
 * @summary Registers a `page` contribution (`id: "usage"`, path `/usage`)
 * drawn by `DcfHarnessUsageScreensComponent` plus the `usageWidget`
 * registry entries the same screen renders. On a server it also mounts
 * `/usage/accounts`; that code is imported only then, so that a host without a
 * server never loads Nest.
 * @const usageBundle
 * @category Usage
 */
export const usageBundle: HarnessBundle = {
  name: "usage",
  register(ctx: HarnessBundleContext): void | Promise<void> {
    contribute(ctx, {
      kind: "page",
      id: USAGE_PAGE_ID,
      path: "/usage",
      title: "Usage & Cost",
      description: "Token usage and spend breakdown across models and agents.",
      component: "DcfHarnessUsageScreensComponent",
      order: 40,
    });
    for (const widget of USAGE_WIDGET_CONTRIBUTIONS) {
      contribute(ctx, widget);
    }
    if (typeof ctx.registerController !== "function") return;
    return import("./UsageAccountsController").then(({ UsageAccountsController }) => {
      ctx.effect(ctx.registerController!(UsageAccountsController));
    });
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @category Usage
 */
export const bundles = [usageBundle];

/**
 * @description Default export of the single usage bundle
 * @category Usage
 */
export default usageBundle;
