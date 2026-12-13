/**
 * @module harness-evals
 * @description Harness eval-plane plugin package.
 * @summary Contributes the eval management page (`/evals`) and the
 * prompt-evaluation page (`/evals/prompt`) through the harness bundle context,
 * so enabling the plugin adds both screens and disabling it removes them and
 * their routes.
 * @category Evals
 */
import "reflect-metadata";
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";

/**
 * @description Register one contribution and record its disposer on the bundle
 * @summary Prefers the context's `registerContribution` hook, falling back to
 * the shared `contributions` registry with the bundle's `pluginId`. The
 * returned disposer is registered via `ctx.effect` so it is unwound with the
 * bundle.
 * @param {HarnessBundleContext} ctx - the bundle context to contribute through.
 * @param {PluginContributionLike} contribution - the contribution to register.
 * @return {void}
 * @throws {Error} when the context exposes no way to register contributions.
 * @function contribute
 * @category Evals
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
    "evals plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Contribution id of the evals management page
 * @const EVALS_PAGE_ID
 * @category Evals
 */
export const EVALS_PAGE_ID = "evals";

/**
 * @description Contribution id of the prompt-evaluation page
 * @const PROMPT_EVAL_PAGE_ID
 * @category Evals
 */
export const PROMPT_EVAL_PAGE_ID = "evals.prompt";

/**
 * @description Plugin bundle that contributes the eval-plane pages
 * @summary Registers the evals management page (`id: "evals"`, path `/evals`,
 * rendered by `HarnessEvalsPage`) and the prompt-evaluation page
 * (`id: "evals.prompt"`, path `/evals/prompt`, rendered by
 * `HarnessPromptEvalPage`). Disabling the bundle removes both pages and their
 * routes; the run and results views are nested under `/evals/runs/:runId` and
 * are gated by the same plugin.
 * @const evalsBundle
 * @category Evals
 */
export const evalsBundle: HarnessBundle = {
  name: "evals",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "page",
      id: EVALS_PAGE_ID,
      path: "/evals",
      title: "Evals",
      description: "Run and inspect prompt and dataset evaluations.",
      component: "HarnessEvalsPage",
      order: 50,
    });
    contribute(ctx, {
      kind: "page",
      id: PROMPT_EVAL_PAGE_ID,
      path: "/evals/prompt",
      title: "Prompt evaluation",
      description: "Compare prompt variants against a dataset.",
      component: "HarnessPromptEvalPage",
      order: 51,
    });
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @category Evals
 */
export const bundles = [evalsBundle];

/**
 * @description Default export of the single evals bundle
 * @category Evals
 */
export default evalsBundle;
