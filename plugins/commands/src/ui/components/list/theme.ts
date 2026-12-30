/**
 * @module harness-commands/ui/components/list/theme
 * @description Tailwind class map of the rows of the custom commands.
 */

/** Class slots of the rows of the custom commands. */
export interface IHarnessCommandsListTheme {
  readonly error: string;
  readonly rowDimmed: string;
  readonly rowMain: string;
  readonly rowHint: string;
  readonly rowError: string;
  readonly rowControls: string;
  readonly muted: string;
  /** Row switch: its label is for assistive technology only. */
  readonly rowToggle: string;
}

const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the rows of the custom commands. */
export const harnessCommandsListTheme = {
  error:
    "m-0 flex flex-wrap items-center gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  rowDimmed: "[&>div:first-child]:opacity-60",
  rowMain: "flex min-w-0 flex-col gap-0.5",
  rowHint: `m-0 truncate font-mono ${muted}`,
  rowError: "m-0 text-xs text-error-600 dark:text-error-400",
  rowControls: "flex flex-wrap items-center justify-end gap-2",
  muted,
  rowToggle: "inline-flex items-center [&>span]:sr-only",
} as const satisfies IHarnessCommandsListTheme;
