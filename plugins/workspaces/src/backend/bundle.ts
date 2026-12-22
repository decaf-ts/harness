/**
 * @module harness-workspaces/backend/bundle
 * @description Bundle registration of the workspaces plugin.
 */
import "reflect-metadata";
import { expose } from "@decaf-ts/for-nest";
import { WorkspaceSettings } from "../shared/models/WorkspaceSettings";
import { WorkspaceSettingsController } from "./http/WorkspaceSettingsController";
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";

// The service validates and merges every write: no generated route. Applied here, as `shared/`
// cannot import for-nest.
expose("never")(WorkspaceSettings);

/**
 * @description Registers one contribution through the harness context.
 * @param {HarnessBundleContext} ctx - bundle context.
 * @param {PluginContributionLike} contribution - contribution to register.
 * @returns {void}
 * @function contribute
 * @memberOf module:harness-workspaces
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
    "workspaces plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Workspaces bundle.
 * @summary Contributes the workspaces page and the files inspector tab. The
 * workspace registry, files API, and branch coordination live in harness core
 * and DevOps integration; this plugin contributes the surfaces and keeps the
 * workspace settings.
 * @const workspacesBundle
 * @type {HarnessBundle}
 * @memberOf module:harness-workspaces
 */
export const workspacesBundle: HarnessBundle = {
  name: "workspaces",
  register(ctx: HarnessBundleContext): void {
    ctx.effect(ctx.registerModel(WorkspaceSettings));
    ctx.effect(ctx.registerController(WorkspaceSettingsController));
    contribute(ctx, {
      kind: "page",
      id: "workspaces",
      path: "/workspaces",
      title: "Workspaces",
      description: "Browse and switch project workspaces.",
      component: "HarnessWorkspacesPage",
      order: 30,
    });
  },
};

/**
 * @description Bundles exported by this package.
 * @const bundles
 * @type {HarnessBundle[]}
 */
export const bundles = [workspacesBundle];

/**
 * @description Default bundle export.
 * @type {HarnessBundle}
 */
export default workspacesBundle;
