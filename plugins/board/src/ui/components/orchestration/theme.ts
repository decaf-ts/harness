/**
 * @module harness-board/ui/components/orchestration/theme
 * @description Theme of the orchestration views.
 */

/**
 * @description Class slots of the orchestration views
 * @interface IHarnessBoardViewsTheme
 * @property {string} root - host column of the views.
 * @property {string} actions - row of actions under the state without a team, at the right.
 * @property {string} view - host column of a view of another plugin.
 * @property {string} state - box of the spinner while a view loads.
 * @property {string} historyFacts - tasks, cost, state and button at the right of a row of the history.
 */
export interface IHarnessBoardViewsTheme {
  readonly root: string;
  readonly actions: string;
  readonly view: string;
  readonly state: string;
  readonly historyFacts: string;
}

export const harnessBoardViewsTheme = {
  root: "min-w-0",
  actions: "flex justify-end",
  view: "min-w-0",
  state: "flex justify-center p-4",
  historyFacts: "flex flex-wrap items-center justify-end gap-2 text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessBoardViewsTheme;
