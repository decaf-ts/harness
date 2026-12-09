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
 * @category Runners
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
    "runners plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Contribution id of the runners page
 * @const RUNNERS_PAGE_ID
 * @category Runners
 */
export const RUNNERS_PAGE_ID = "runners";

/**
 * @description Plugin bundle that contributes the agent-runners page
 * @summary Registers a `page` contribution (`id: "runners"`, path
 * `/runners`) rendered by the `HarnessRunnersPage` component.
 * @const runnersBundle
 * @category Runners
 */
export const runnersBundle: HarnessBundle = {
  name: "runners",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "page",
      id: RUNNERS_PAGE_ID,
      path: "/runners",
      title: "Runners",
      component: "HarnessRunnersPage",
      order: 30,
    });
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @category Runners
 */
export const bundles = [runnersBundle];

/**
 * @description Default export of the single runners bundle
 * @category Runners
 */
export default runnersBundle;
