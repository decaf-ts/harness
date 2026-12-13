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
 * @description Contribution id of the agentic "Team run" page.
 * @summary The page hosts the live orchestrator→child delegation tree and the
 * streamed conversations (P9-C); it is absent when this plugin is disabled.
 * @const TEAM_RUN_PAGE_ID
 * @category Plugins
 * @memberOf module:harness/plugins/studio-agents
 */
export const TEAM_RUN_PAGE_ID = "studio.team-run";

/**
 * @description Contribution id of the Agent hierarchy builder page.
 * @summary The page creates and edits persisted orchestrator→child trees
 * (P9-Q) and is absent when this plugin is disabled.
 * @const HIERARCHY_PAGE_ID
 * @category Plugins
 * @memberOf module:harness/plugins/studio-agents
 */
export const HIERARCHY_PAGE_ID = "studio.hierarchy";

/**
 * @description Studio Agents bundle.
 * @summary Contributes the `/studio/agents` page (`HarnessAgentLibrary`), the
 * agent inspector tab (`HarnessAgentEditor`), the `/studio/hierarchy` builder
 * page (`HarnessAgentHierarchyPage`), and the `/studio/team-run` agentic run
 * page (`HarnessAgenticRunPage`).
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
      description: "Agent library and editor for studio-authored personas.",
      component: "HarnessAgentLibrary",
      order: 30,
    });
    contribute(ctx, {
      kind: "inspectorTab",
      id: AGENT_INSPECTOR_ID,
      title: "Agent",
      description: "Inspect and edit the selected agent definition.",
      component: "HarnessAgentEditor",
      scope: ["agent"],
      order: 30,
    });
    contribute(ctx, {
      kind: "page",
      id: TEAM_RUN_PAGE_ID,
      path: "/studio/team-run",
      title: "Team run",
      description:
        "Run the orchestrator agent and watch live delegations and conversations.",
      component: "HarnessAgenticRunPage",
      order: 35,
    });
    contribute(ctx, {
      kind: "page",
      id: HIERARCHY_PAGE_ID,
      path: "/studio/hierarchy",
      title: "Hierarchy",
      description:
        "Create and edit the orchestrator→child agent tree, instructions, and depth.",
      component: "HarnessAgentHierarchyPage",
      order: 34,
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
