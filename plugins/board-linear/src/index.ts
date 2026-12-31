import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type {
  BoardSourceRegistryLike,
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";
import { LinearBoardSourceProvider } from "./provider";

export * from "./provider";

/**
 * @description Registers one contribution through the harness context.
 * @param {HarnessBundleContext} ctx - bundle context.
 * @param {PluginContributionLike} contribution - contribution to register.
 * @returns {void}
 * @function contribute
 * @memberOf module:harness-board-linear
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
    "board.linear plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Linear board-source bundle.
 * @summary Contributes the `linear` board source to the catalog and registers
 * the Linear intake provider with the core board-source registry. The provider
 * disposer is collected through `ctx.effect`, so disabling the plugin removes
 * only the Linear intake.
 * @const boardLinearBundle
 * @type {HarnessBundle}
 * @memberOf module:harness-board-linear
 */
export const boardLinearBundle: HarnessBundle = {
  name: "board.linear",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "boardSource",
      id: "linear",
      title: "Linear",
      description: "Board tasks backed by Linear issues.",
      provider: "linear",
      order: 50,
    });
    try {
      const registry = Service.get("harness-board-sources") as unknown as
        | BoardSourceRegistryLike
        | undefined;
      if (registry && typeof registry.register === "function") {
        ctx.effect(registry.register(new LinearBoardSourceProvider()));
      }
    } catch {
      // The catalog contribution still loads when the core registry is absent.
    }
  },
};

/**
 * @description Bundles exported by this package.
 * @const bundles
 * @type {HarnessBundle[]}
 */
export const bundles = [boardLinearBundle];

/**
 * @description Default bundle export.
 * @type {HarnessBundle}
 */
export default boardLinearBundle;
