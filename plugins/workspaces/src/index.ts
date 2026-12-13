import "reflect-metadata";
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";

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
 * and DevOps integration; this plugin only contributes the surfaces.
 * @const workspacesBundle
 * @type {HarnessBundle}
 * @memberOf module:harness-workspaces
 */
export const workspacesBundle: HarnessBundle = {
  name: "workspaces",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "page",
      id: "workspaces",
      path: "/workspaces",
      title: "Workspaces",
      description: "Browse and switch project workspaces.",
      component: "HarnessWorkspacesPage",
      order: 30,
    });
    contribute(ctx, {
      kind: "inspectorTab",
      id: "workspaces.files",
      title: "Workspace Files",
      description: "File tree for the selected workspace.",
      component: "HarnessWorkspaceFilesTab",
      scope: ["workspace"],
      order: 20,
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
