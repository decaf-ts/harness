/**
 * @module harness-board/ui/components/orchestration/theme
 * @description Theme of the orchestration views.
 */

/**
 * @description Class slots of the orchestration views
 * @interface IHarnessBoardViewsTheme
 * @property {string} root - host column of the views.
 * @property {string} actions - row of actions under the state without a team, at the right.
 */
export interface IHarnessBoardViewsTheme {
  readonly root: string;
  readonly actions: string;
}

export const harnessBoardViewsTheme = {
  root: "min-w-0",
  actions: "flex justify-end",
} as const satisfies IHarnessBoardViewsTheme;
