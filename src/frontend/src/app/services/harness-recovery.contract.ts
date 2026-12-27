/**
 * @description Framework-free mirror of the `session-auto-resume` recovery
 * descriptor used by the host REST client.
 * @summary `@decaf-ts/harness-session-auto-resume/ui` re-exports the recovery descriptor
 * from the same barrel that declares the recovery card and other Angular
 * components, so importing the descriptor at runtime pulls `NgxComponentDirective`
 * (and its module-level `setOnWindow`) into Node-based Jest suites. This module
 * carries the identical descriptor as a plain constant so the harness client can
 * build recovery routes without executing Angular UI module side effects. The
 * values are a mirror of `HARNESS_RECOVERY_DESCRIPTOR` in
 * `@decaf-ts/harness-session-auto-resume/ui` (which itself mirrors
 * `plugins/session-auto-resume/src/contracts.ts`); keep every field identical.
 */

import type {
  HarnessRecoveryDescriptor,
  SessionAutoResumeItem,
  SessionAutoResumeView,
} from "@decaf-ts/harness-session-auto-resume/ui";

/**
 * @description Browser-safe recovery descriptor mirror
 * @summary Same plugin id, route prefix, relative routes, live channel, and
 * defaults as `HARNESS_RECOVERY_DESCRIPTOR` from
 * `@decaf-ts/harness-session-auto-resume/ui`, but importable without loading Angular UI
 * components. `satisfies` keeps the shape aligned with the for-angular mirror.
 * @const HARNESS_RECOVERY_DESCRIPTOR
 * @type {HarnessRecoveryDescriptor}
 */
export const HARNESS_RECOVERY_DESCRIPTOR = {
  packageName: "@decaf-ts/harness-session-auto-resume",
  pluginId: "session-auto-resume",
  route: "session-auto-resume",
  viewPath: "",
  decidePath: "decide",
  streamPath: "stream",
  eventChannel: "session/auto-resume",
  defaults: {
    policy: "ask",
    unsettledPolicy: "ask",
    settleMs: 60_000,
    concurrency: 2,
    selectionLimit: 10,
  },
} as const satisfies HarnessRecoveryDescriptor;

/**
 * @description Browser-safe recovery plugin id mirror
 * @summary Same `session-auto-resume` id as `HARNESS_RECOVERY_PLUGIN_ID` from
 * `@decaf-ts/harness-session-auto-resume/ui`, exposed without that barrel's Angular UI
 * runtime side effects. The recovery service probes this value, so importing it
 * from here keeps the runtime gate pinned to the descriptor even when the
 * for-angular barrel's value export is unavailable.
 * @const HARNESS_RECOVERY_PLUGIN_ID
 * @type {string}
 */
export const HARNESS_RECOVERY_PLUGIN_ID: string =
  HARNESS_RECOVERY_DESCRIPTOR.pluginId;

/**
 * @description Name of the `Recovery` update item of the session auto-resume plugin
 * @summary Mirror of `RECOVERY_UPDATES` of the plugin's contracts: the item is `all`, and the
 * page reads the view again each time the updates entry says it changed.
 * @const RECOVERY_UPDATES
 * @type {string}
 */
export const RECOVERY_UPDATES = "Recovery";

/**
 * @description Undecided recovery items mirror
 * @summary Same filter as `recoveryUndecidedItems` of the session-auto-resume plugin: only items
 * marked `awaiting-decision` need a user decision.
 * @param {SessionAutoResumeView | null | undefined} view - the recovery view.
 * @returns {SessionAutoResumeItem[]} undecided items in discovery order.
 * @function recoveryUndecidedItems
 */
export function recoveryUndecidedItems(
  view: SessionAutoResumeView | null | undefined
): SessionAutoResumeItem[] {
  return (view?.items ?? []).filter((item) => item.status === "awaiting-decision");
}

/**
 * @description Whether the recovery view has work to show, mirroring `recoveryHasWork` of the plugin
 * @param {SessionAutoResumeView | null | undefined} view - the recovery view.
 * @returns {boolean} true when there is a candidate or an earlier report.
 * @function recoveryHasWork
 */
export function recoveryHasWork(
  view: SessionAutoResumeView | null | undefined
): boolean {
  if (!view) return false;
  return view.items.length > 0 || view.earlierRuns.length > 0;
}
