/**
 * @module harness-board/ui/components/sources/theme
 * @description Tailwind class map of the board sources settings.
 */

/** Class slots of the board sources settings. */
export interface IHarnessBoardSourcesTheme {
  readonly list: string;
  readonly search: string;
  readonly sourceButton: string;
  readonly sourceSelected: string;
  readonly muted: string;
  readonly keyRow: string;
  readonly keyActions: string;
  readonly cardContent: string;
  readonly help: string;
  readonly fieldError: string;
  readonly statusControls: string;
  readonly addRow: string;
  readonly addField: string;
  readonly suggestions: string;
  readonly logRow: string;
  readonly rowActions: string;
}

const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the board sources settings. */
export const harnessBoardSourcesTheme = {
  list: "flex flex-col gap-3",
  search: "px-1",
  sourceButton: "h-auto! w-full! items-stretch! p-0! text-left! whitespace-normal! [&>span]:w-full!",
  sourceSelected: "bg-[var(--dcf-harness-interactive-hover)]!",
  muted,
  keyRow: "flex flex-wrap items-center gap-2",
  keyActions: "flex items-center justify-end gap-2",
  cardContent: "flex flex-col gap-3 px-6 py-4",
  help: "m-0 text-xs text-gray-500 dark:text-gray-400",
  fieldError: "m-0 text-xs text-error-600 dark:text-error-400",
  statusControls: "flex flex-wrap items-center justify-end gap-2",
  addRow: "flex flex-wrap items-center gap-2 px-6 py-4",
  addField: "min-w-48 flex-1",
  suggestions: "flex flex-wrap items-center gap-2 px-6 pb-4",
  logRow: "flex flex-wrap items-center justify-end gap-2",
  rowActions: "flex flex-wrap items-center justify-end gap-2",
} as const satisfies IHarnessBoardSourcesTheme;
