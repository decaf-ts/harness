/**
 * @module harness-board/ui/components/orchestration/theme
 * @description Theme of the orchestration views.
 */

/**
 * @description Class slots of the orchestration views
 * @interface IHarnessBoardViewsTheme
 * @property {string} root - host column of the views.
 */
export interface IHarnessBoardViewsTheme {
  readonly root: string;
}

export const harnessBoardViewsTheme = {
  root: "min-w-0",
} as const satisfies IHarnessBoardViewsTheme;
