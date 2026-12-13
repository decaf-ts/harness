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
 * @memberOf module:harness-projects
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
    "projects plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Projects bundle.
 * @summary Contributes the projects page and settings section. The project
 * model and `/projects` controller live in harness core, so disabling this
 * plugin only hides the screen; the project data stays queryable.
 * @const projectsBundle
 * @type {HarnessBundle}
 * @memberOf module:harness-projects
 */
export const projectsBundle: HarnessBundle = {
  name: "projects",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "page",
      id: "projects",
      path: "/projects",
      title: "Projects",
      description: "Project registry and workspace associations.",
      component: "HarnessProjectsPage",
      order: 20,
    });
    contribute(ctx, {
      kind: "settingsSection",
      id: "projects",
      title: "Projects",
      description: "Configure projects and their defaults.",
      component: "HarnessProjectSettings",
      order: 40,
    });
  },
};

/**
 * @description Bundles exported by this package.
 * @const bundles
 * @type {HarnessBundle[]}
 */
export const bundles = [projectsBundle];

/**
 * @description Default bundle export.
 * @type {HarnessBundle}
 */
export default projectsBundle;
