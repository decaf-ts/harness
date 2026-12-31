import "reflect-metadata";
import { Service } from "@decaf-ts/core";
export * from "./shared/index.js";
import type {
  HarnessBundle,
  HarnessBundleContext,
  PluginContributionLike,
} from "./contracts";

/**
 * @description Registers one contribution through the harness context.
 * @summary Prefers the loader-provided `registerContribution` (which stamps
 * the owning plugin id and collects the disposer) and falls back to the raw
 * contribution registry so the plugin works under either hosting shape.
 * @param {HarnessBundleContext} ctx - bundle context.
 * @param {PluginContributionLike} contribution - contribution to register.
 * @returns {void}
 * @function contribute
 * @memberOf module:harness-board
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
    "board plugin: the bundle context cannot register contributions"
  );
}

/**
 * @description Column contributions contributed by the board plugin.
 * @summary Ids mirror the core board column ids so the UI can bind them to the
 * `/board` response.
 * @const BOARD_COLUMN_CONTRIBUTIONS
 */
export const BOARD_COLUMN_CONTRIBUTIONS: PluginContributionLike[] = [
  { kind: "boardColumn", id: "backlog", title: "Backlog", description: "Tasks that are not yet scheduled.", sourceId: "local", order: 10 },
  { kind: "boardColumn", id: "todo", title: "To Do", description: "Tasks selected for the current cycle.", sourceId: "local", order: 20 },
  {
    kind: "boardColumn",
    id: "in_progress",
    title: "In Progress",
    description: "Tasks actively being worked on.",
    sourceId: "local",
    order: 30,
  },
  {
    kind: "boardColumn",
    id: "in_review",
    title: "In Review",
    description: "Tasks awaiting review or approval.",
    sourceId: "local",
    order: 40,
  },
  { kind: "boardColumn", id: "blocked", title: "Blocked", description: "Tasks waiting on a dependency or decision.", sourceId: "local", order: 50 },
  { kind: "boardColumn", id: "done", title: "Done", description: "Completed tasks.", sourceId: "local", order: 60 },
];

/**
 * @description Board bundle.
 * @summary Contributes the `/board` page, the canonical columns, and the local
 * board source. The local source is the core task store, so this plugin never
 * loses local tasks when external sources are disabled.
 * @const boardBundle
 * @type {HarnessBundle}
 * @memberOf module:harness-board
 */
export const boardBundle: HarnessBundle = {
  name: "board",
  register(ctx: HarnessBundleContext): void {
    contribute(ctx, {
      kind: "page",
      id: "board",
      path: "/board",
      title: "Board",
      description: "Kanban board of local and external task sources.",
      component: "HarnessBoardPage",
      order: 10,
    });
    contribute(ctx, {
      kind: "boardSource",
      id: "local",
      title: "Harness board",
      description: "The built-in local task store surfaced as a board source.",
      provider: "local",
      order: 10,
    });
    for (const column of BOARD_COLUMN_CONTRIBUTIONS) {
      contribute(ctx, column);
    }
    try {
      const sync = Service.get("harness-board-sync") as unknown as
        | { useSurface?(): () => void }
        | undefined;
      if (sync && typeof sync.useSurface === "function") {
        ctx.effect(sync.useSurface());
      }
    } catch {
      // The board still loads when the core sync service is absent.
    }
  },
};

/**
 * @description Bundles exported by this package.
 * @const bundles
 * @type {HarnessBundle[]}
 */
export const bundles = [boardBundle];

/**
 * @description Default bundle export.
 * @type {HarnessBundle}
 */
export default boardBundle;
