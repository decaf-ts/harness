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
 * @category Runners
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
    "runners plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Contribution id of the runners page
 * @const RUNNERS_PAGE_ID
 * @category Runners
 */
export const RUNNERS_PAGE_ID = "runners";

/**
 * @description Agent-runner descriptors contributed by the runners plugin
 * @summary Each entry is an open `agentRunner` contribution the client collects
 * through `byKind.agentRunner` to populate the Runners screen. The set mirrors
 * the product's native and external CLI execution backends; a backend that is
 * absent on the host still lists here and is reported unhealthy by the host.
 * @const RUNNER_CONTRIBUTIONS
 * @category Runners
 */
export const RUNNER_CONTRIBUTIONS: PluginContributionLike[] = [
  {
    kind: "agentRunner",
    id: "native",
    label: "Native",
    description: "Executes agent turns in-process through the harness LLM seam.",
    capabilities: ["llm", "tools", "streaming"],
    order: 10,
  },
  {
    kind: "agentRunner",
    id: "opencode",
    label: "opencode",
    description: "Delegates turns to a local opencode CLI session.",
    capabilities: ["cli", "tools", "streaming", "resume"],
    order: 20,
  },
  {
    kind: "agentRunner",
    id: "claude-code",
    label: "Claude Code",
    description: "Delegates turns to a local Claude Code CLI session.",
    capabilities: ["cli", "tools", "streaming", "resume"],
    order: 30,
  },
  {
    kind: "agentRunner",
    id: "codex",
    label: "Codex",
    description: "Delegates turns to a local Codex CLI session.",
    capabilities: ["cli", "tools", "streaming", "resume"],
    order: 40,
  },
];

/**
 * @description Plugin bundle that contributes the agent-runners page and registry
 * @summary Registers a `page` contribution (`id: "runners"`, path
 * `/runners`) rendered by the `HarnessRunnersPage` component, plus the
 * `agentRunner` registry entries the same screen renders. Every registration
 * is reversible, so disabling the plugin removes both the page and the runners.
 * @const runnersBundle
 * @category Runners
 */
export const runnersBundle: HarnessBundle = {
  name: "runners",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "page",
      id: RUNNERS_PAGE_ID,
      path: "/runners",
      title: "Runners",
      description: "Select and configure agent execution runners.",
      component: "HarnessRunnersPage",
      order: 30,
    });
    for (const runner of RUNNER_CONTRIBUTIONS) {
      contribute(ctx, runner);
    }
  },
};

/**
 * @description Every bundle exported by this plugin package
 * @const bundles
 * @category Runners
 */
export const bundles = [runnersBundle];

/**
 * @description Default export of the single runners bundle
 * @category Runners
 */
export default runnersBundle;
