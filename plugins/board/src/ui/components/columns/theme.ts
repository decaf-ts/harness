/**
 * @module harness-board/ui/components/columns/theme
 * @description Tailwind class map of the rows of the board columns.
 */

/** Class slots of the rows of the board columns. */
export interface IHarnessBoardColumnsTheme {
  readonly error: string;
  readonly rowMain: string;
  readonly rowControls: string;
  readonly muted: string;
  /** Row switch: its label is for assistive technology only. */
  readonly rowToggle: string;
}

const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the rows of the board columns. */
export const harnessBoardColumnsTheme = {
  error:
    "m-0 flex flex-wrap items-center gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  rowMain: "flex min-w-0 flex-col gap-0.5",
  rowControls: "flex flex-wrap items-center justify-end gap-2",
  muted,
  rowToggle: "inline-flex items-center [&>span]:sr-only",
} as const satisfies IHarnessBoardColumnsTheme;
