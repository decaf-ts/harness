import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type {
  BoardSourceRegistryLike,
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";
import { ZendeskBoardSourceProvider } from "./provider";

export * from "./provider";

/**
 * @description Registers one contribution through the harness context.
 * @param {HarnessBundleContext} ctx - bundle context.
 * @param {PluginContributionLike} contribution - contribution to register.
 * @returns {void}
 * @function contribute
 * @memberOf module:harness-board-zendesk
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
    "board.zendesk plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Zendesk board-source bundle.
 * @summary Contributes the `zendesk` board source to the catalog and registers
 * the Zendesk intake provider with the core board-source registry. The
 * provider disposer is collected through `ctx.effect`, so disabling the
 * plugin removes only the Zendesk intake.
 * @const boardZendeskBundle
 * @type {HarnessBundle}
 * @memberOf module:harness-board-zendesk
 */
export const boardZendeskBundle: HarnessBundle = {
  name: "board.zendesk",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "boardSource",
      id: "zendesk",
      title: "Zendesk",
      description: "Board tasks backed by Zendesk tickets.",
      provider: "zendesk",
      order: 60,
    });
    try {
      const registry = Service.get("harness-board-sources") as unknown as
        | BoardSourceRegistryLike
        | undefined;
      if (registry && typeof registry.register === "function") {
        ctx.effect(registry.register(new ZendeskBoardSourceProvider()));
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
export const bundles = [boardZendeskBundle];

/**
 * @description Default bundle export.
 * @type {HarnessBundle}
 */
export default boardZendeskBundle;
