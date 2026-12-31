import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type {
  BoardSourceRegistryLike,
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";
import { GitlabBoardSourceProvider } from "./provider";

export * from "./provider";

/**
 * @description Registers one contribution through the harness context.
 * @param {HarnessBundleContext} ctx - bundle context.
 * @param {PluginContributionLike} contribution - contribution to register.
 * @returns {void}
 * @function contribute
 * @memberOf module:harness-board-gitlab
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
    "board.gitlab plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description GitLab board-source bundle.
 * @summary Contributes the `gitlab` board source to the catalog and registers
 * the GitLab intake provider with the core board-source registry. The provider
 * accepts an optional `BoardIntakeScope` for scoped pulls and keeps global
 * settings when unscoped. The provider disposer is collected through
 * `ctx.effect`, so disabling the plugin removes only the GitLab intake.
 * @const boardGitlabBundle
 * @type {HarnessBundle}
 * @memberOf module:harness-board-gitlab
 */
export const boardGitlabBundle: HarnessBundle = {
  name: "board.gitlab",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "boardSource",
      id: "gitlab",
      title: "GitLab",
      description: "Board tasks backed by GitLab issues.",
      provider: "gitlab",
      order: 40,
    });
    try {
      const registry = Service.get("harness-board-sources") as unknown as
        | BoardSourceRegistryLike
        | undefined;
      if (registry && typeof registry.register === "function") {
        ctx.effect(registry.register(new GitlabBoardSourceProvider()));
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
export const bundles = [boardGitlabBundle];

/**
 * @description Default bundle export.
 * @type {HarnessBundle}
 */
export default boardGitlabBundle;
