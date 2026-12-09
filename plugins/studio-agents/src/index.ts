import "reflect-metadata";
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";

/**
 * @description Register one contribution with the host via whichever
 * registration helper the context exposes.
 * @summary Prefers `registerContribution`, falls back to the
 * `contributions` registry, and throws when neither is available.
 * @param {HarnessBundleContext} ctx - the bundle context.
 * @param {PluginContributionLike} contribution - the contribution to register.
 * @returns {void}
 * @function contribute
 * @category Plugins
 * @memberOf module:harness/plugins/studio-agents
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
    "studio.agents plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Contribution id of the Agents page.
 * @const AGENTS_PAGE_ID
 * @category Plugins
 * @memberOf module:harness/plugins/studio-agents
 */
export const AGENTS_PAGE_ID = "studio.agents";

/**
 * @description Contribution id of the agent inspector tab.
 * @const AGENT_INSPECTOR_ID
 * @category Plugins
 * @memberOf module:harness/plugins/studio-agents
 */
export const AGENT_INSPECTOR_ID = "studio.agent";

/**
 * @description Studio Agents bundle.
 * @summary Contributes the `/studio/agents` page (`HarnessAgentLibrary`) and
 * the agent inspector tab (`HarnessAgentEditor`).
 * @const studioAgentsBundle
 * @category Plugins
 * @memberOf module:harness/plugins/studio-agents
 */
export const studioAgentsBundle: HarnessBundle = {
  name: "studio.agents",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "page",
      id: AGENTS_PAGE_ID,
      path: "/studio/agents",
      title: "Agents",
      component: "HarnessAgentLibrary",
      order: 30,
    });
    contribute(ctx, {
      kind: "inspectorTab",
      id: AGENT_INSPECTOR_ID,
      title: "Agent",
      component: "HarnessAgentEditor",
      scope: ["agent"],
      order: 30,
    });
  },
};

/**
 * @description All bundles exported by this plugin.
 * @const bundles
 * @category Plugins
 * @memberOf module:harness/plugins/studio-agents
 */
export const bundles = [studioAgentsBundle];
export default studioAgentsBundle;
