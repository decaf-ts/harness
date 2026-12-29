/**
 * @module harness-commands/ui/components/import/theme
 * @description Tailwind class map of the import window of the custom commands.
 */

/** Class slots of the import window of the custom commands. */
export interface IHarnessCommandsImportTheme {
  readonly mode: string;
  readonly modeField: string;
  readonly state: string;
  readonly error: string;
  readonly rowMain: string;
  readonly rowText: string;
  readonly muted: string;
  readonly toggle: string;
  readonly dialog: string;
  readonly selectAll: string;
  readonly group: string;
  readonly groupToggle: string;
  readonly groupTitle: string;
  readonly groupBody: string;
  readonly candidate: string;
  readonly candidateSkipped: string;
}

const focus =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400";
const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the import window of the custom commands. */
export const harnessCommandsImportTheme = {
  mode: "flex flex-wrap items-center gap-3",
  modeField: "block w-44 shrink-0",
  state: "m-0 py-2 text-sm text-gray-600 dark:text-gray-300",
  error:
    "m-0 flex flex-wrap items-center gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  rowMain: "flex min-w-0 flex-1 basis-48 flex-col gap-0.5",
  rowText: `m-0 line-clamp-2 break-words ${muted}`,
  muted,
  toggle: "inline-flex items-center gap-2 text-xs",
  dialog: "flex flex-col gap-3 text-gray-900 dark:text-white",
  selectAll:
    "flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2 text-sm dark:border-gray-700",
  group:
    "flex flex-col border-b border-gray-200 pb-2 last:border-b-0 dark:border-gray-700",
  groupToggle: `flex w-full cursor-pointer items-center gap-2 border-0 bg-transparent py-1 text-left text-gray-900 dark:text-white ${focus}`,
  groupTitle: "text-sm font-semibold",
  groupBody:
    "ml-2 flex flex-col divide-y divide-gray-200 border-l border-gray-200 pl-3 dark:divide-gray-700 dark:border-gray-700",
  candidate: "flex items-start gap-3 py-2",
  candidateSkipped: "opacity-60",
} as const satisfies IHarnessCommandsImportTheme;
