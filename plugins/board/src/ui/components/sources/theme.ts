/**
 * @module harness-board/ui/components/sources/theme
 * @description Tailwind class map of the board sources settings.
 */

/** Class slots of the board sources settings. */
export interface IHarnessBoardSourcesTheme {
  readonly error: string;
  readonly muted: string;
  readonly keyRow: string;
  readonly keyActions: string;
  readonly cardContent: string;
  readonly help: string;
  readonly statusRow: string;
  readonly statusControls: string;
  readonly addRow: string;
  readonly addField: string;
  readonly logRow: string;
  readonly rowToggle: string;
  readonly rowActions: string;
}

const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the board sources settings. */
export const harnessBoardSourcesTheme = {
  error:
    "m-0 flex flex-wrap items-center gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  muted,
  keyRow: "flex flex-wrap items-center gap-2",
  keyActions: "flex items-center justify-end gap-2",
  cardContent: "flex flex-col gap-3 px-6 py-4",
  help: "m-0 text-xs text-gray-500 dark:text-gray-400",
  statusRow: "flex min-w-0 flex-col gap-0.5",
  statusControls: "flex flex-wrap items-center justify-end gap-2",
  addRow: "flex flex-wrap items-center gap-2 px-6 py-4",
  addField: "min-w-48 flex-1",
  logRow: "flex flex-wrap items-center justify-end gap-2",
  rowToggle: "inline-flex items-center [&>span]:sr-only",
  rowActions: "flex flex-wrap items-center justify-end gap-2",
} as const satisfies IHarnessBoardSourcesTheme;
