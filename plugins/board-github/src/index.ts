import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type {
  BoardSourceRegistryLike,
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";
import { GithubBoardSourceProvider } from "./provider";

export * from "./provider";

/**
 * @description Registers one contribution through the harness context.
 * @param {HarnessBundleContext} ctx - bundle context.
 * @param {PluginContributionLike} contribution - contribution to register.
 * @returns {void}
 * @function contribute
 * @memberOf module:harness-board-github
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
    "board.github plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description GitHub board-source bundle.
 * @summary Contributes the `github` board source to the catalog and registers
 * the GitHub intake provider with the core board-source registry. The provider
 * accepts an optional `BoardIntakeScope` for scoped pulls and keeps global
 * settings when unscoped. The provider disposer is collected through
 * `ctx.effect`, so disabling the plugin removes only the GitHub intake.
 * @const boardGithubBundle
 * @type {HarnessBundle}
 * @memberOf module:harness-board-github
 */
export const boardGithubBundle: HarnessBundle = {
  name: "board.github",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "boardSource",
      id: "github",
      title: "GitHub",
      description: "Board tasks backed by GitHub issues and pull requests.",
      provider: "github",
      order: 30,
    });
    try {
      const registry = Service.get("harness-board-sources") as unknown as
        | BoardSourceRegistryLike
        | undefined;
      if (registry && typeof registry.register === "function") {
        ctx.effect(registry.register(new GithubBoardSourceProvider()));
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
export const bundles = [boardGithubBundle];

/**
 * @description Default bundle export.
 * @type {HarnessBundle}
 */
export default boardGithubBundle;
