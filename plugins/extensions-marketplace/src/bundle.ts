import "reflect-metadata";
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";
import { MarketplaceController } from "./http/MarketplaceController";
import { MarketplaceError } from "./errors";

/**
 * @description Contribution id of the Extensions marketplace page
 * @const MARKETPLACE_PAGE_ID
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export const MARKETPLACE_PAGE_ID = "extensions.marketplace";

/**
 * @description Register one contribution and record its disposer
 * @summary Prefers the context's `registerPage`, falls back to
 * `registerContribution` and then the shared `contributions` registry. The
 * returned disposer is pushed through `ctx.effect` so disabling the plugin
 * unwinds exactly this contribution.
 * @param {HarnessBundleContext} ctx - the bundle context.
 * @param {PluginContributionLike} contribution - the contribution to register.
 * @returns {void}
 * @throws {MarketplaceError} when the context exposes no registration surface.
 * @function contribute
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export function contribute(
  ctx: HarnessBundleContext,
  contribution: PluginContributionLike
): void {
  if (typeof ctx.registerPage === "function") {
    ctx.effect(ctx.registerPage(contribution));
    return;
  }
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
  throw new MarketplaceError(
    "extensions.marketplace plugin: the bundle context cannot register contributions",
    "MarketplaceRegistrationError",
    500
  );
}

/**
 * @description Extensions marketplace bundle
 * @summary Contributes the `/extensions` marketplace page and mounts
 * {@link MarketplaceController} at `/marketplace` (catalog endpoints). The
 * installed-plugin list stays core; disabling this bundle removes only the
 * marketplace page and its catalog controller.
 * @const marketplaceBundle
 * @type {HarnessBundle}
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 * @example
 * ```typescript
 * import marketplaceBundle from "@decaf-ts/harness-extensions-marketplace";
 *
 * console.log(marketplaceBundle.name); // "extensions.marketplace"
 * ```
 */
export const marketplaceBundle: HarnessBundle = {
  name: "extensions.marketplace",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "page",
      id: MARKETPLACE_PAGE_ID,
      path: "/extensions",
      title: "Extensions",
      description: "Browse and manage installable harness plugins.",
      component: "HarnessExtensionsMarketplace",
      order: 60,
    });
    if (typeof ctx.registerController === "function") {
      ctx.effect(ctx.registerController(MarketplaceController));
    }
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @type {ReadonlyArray<HarnessBundle>}
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export const bundles = [marketplaceBundle];

/**
 * @description Default export of the marketplace bundle
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export default marketplaceBundle;
