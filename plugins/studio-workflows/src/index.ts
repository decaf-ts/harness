import "reflect-metadata";
import { Service } from "@decaf-ts/core";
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
 * @memberOf module:harness/plugins/studio-workflows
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
    "studio.workflows plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Contribution id of the Workflows page.
 * @const WORKFLOWS_PAGE_ID
 * @category Plugins
 * @memberOf module:harness/plugins/studio-workflows
 */
export const WORKFLOWS_PAGE_ID = "studio.workflows";

/**
 * @description Contribution id of the workflow block inspector tab.
 * @const BLOCK_INSPECTOR_ID
 * @category Plugins
 * @memberOf module:harness/plugins/studio-workflows
 */
export const BLOCK_INSPECTOR_ID = "studio.workflow.block";

/**
 * @description Studio Workflows bundle.
 * @summary Contributes the `/studio/workflows` page (`HarnessWorkflowCanvas`)
 * and the block inspector tab (`HarnessBlockInspector`), and holds the surface
 * of the workflow triggers while the plugin is on.
 * @const studioWorkflowsBundle
 * @category Plugins
 * @memberOf module:harness/plugins/studio-workflows
 */
export const studioWorkflowsBundle: HarnessBundle = {
  name: "studio.workflows",
  register(ctx: HarnessBundleContext): void {
    try {
      const triggers = Service.get("harness-workflow-triggers") as unknown as
        | { useSurface?: () => () => void }
        | undefined;
      if (triggers && typeof triggers.useSurface === "function") {
        ctx.effect(triggers.useSurface());
      }
    } catch {
      // The contributions still load when the core trigger owner is absent.
    }
    contribute(ctx, {
      kind: "page",
      id: WORKFLOWS_PAGE_ID,
      path: "/studio/workflows",
      title: "Workflows",
      description: "Workflow canvas for composing and running mixed blocks.",
      component: "HarnessWorkflowCanvas",
      order: 40,
    });
    contribute(ctx, {
      kind: "inspectorTab",
      id: BLOCK_INSPECTOR_ID,
      title: "Block",
      description: "Inspect and configure the selected workflow block.",
      component: "HarnessBlockInspector",
      scope: ["workflow"],
      order: 40,
    });
  },
};

/**
 * @description All bundles exported by this plugin.
 * @const bundles
 * @category Plugins
 * @memberOf module:harness/plugins/studio-workflows
 */
export const bundles = [studioWorkflowsBundle];
export default studioWorkflowsBundle;
