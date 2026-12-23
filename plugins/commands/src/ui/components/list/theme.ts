/**
 * @module harness-commands/ui/components/list/theme
 * @description Tailwind class map of the rows of the custom commands.
 */

/** Class slots of the rows of the custom commands. */
export interface IHarnessCommandsListTheme {
  /** What takes the place of the rows: loading, failure or nothing yet. */
  readonly section: string;
  readonly button: string;
  readonly iconButton: string;
  readonly state: string;
  readonly error: string;
  readonly list: string;
  readonly row: string;
  readonly rowDimmed: string;
  readonly rowMain: string;
  readonly rowTitle: string;
  readonly rowText: string;
  readonly rowHint: string;
  readonly rowError: string;
  readonly rowControls: string;
  readonly muted: string;
  /** Row switch: its label is for assistive technology only. */
  readonly rowToggle: string;
}

const focus =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400";
const button = `min-h-8 cursor-pointer rounded-lg border px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const neutral =
  "border-gray-200 bg-white text-gray-900 hover:bg-gray-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06]";
const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the rows of the custom commands. */
export const harnessCommandsListTheme = {
  section: "flex flex-col gap-3 px-6 py-4",
  button: `${button} ${neutral}`,
  iconButton: `${button} ${neutral} inline-flex size-8 items-center justify-center px-0`,
  state: "m-0 py-2 text-sm text-gray-600 dark:text-gray-300",
  error:
    "m-0 flex flex-wrap items-center gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  list: "m-0 flex list-none flex-col divide-y divide-[var(--dcf-harness-color-border)] p-0",
  row: "flex flex-wrap items-center gap-3 px-6 py-3",
  rowDimmed: "[&>div:first-child]:opacity-60",
  rowMain: "flex min-w-0 flex-1 basis-48 flex-col gap-0.5",
  rowTitle: "m-0 text-sm font-medium break-words",
  rowText: `m-0 line-clamp-2 break-words ${muted}`,
  rowHint: `m-0 truncate font-mono ${muted}`,
  rowError: "m-0 text-xs text-error-600 dark:text-error-400",
  rowControls: "ml-auto flex shrink-0 flex-wrap items-center gap-2",
  muted,
  rowToggle: "inline-flex items-center [&>span]:sr-only",
} as const satisfies IHarnessCommandsListTheme;
