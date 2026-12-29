/**
 * @module harness-workspaces/ui/components/projects/theme
 * @description Tailwind class map of the Projects section of the settings.
 */

/** Class slots of the Projects section. */
export interface IHarnessWorkspacesProjectsTheme {
  /** What takes the place of the rows: loading, failure or no rows. */
  readonly section: string;
  /** The loading line inside the card. */
  readonly state: string;
  /** The failure line inside the card, with its Retry button. */
  readonly error: string;
  readonly button: string;
  /** The `...` button of a row. */
  readonly iconButton: string;
  /** The lines under the name and path of a row. */
  readonly rowMain: string;
  readonly meta: string;
  readonly modalBody: string;
  readonly actions: string;
  readonly fieldError: string;
}

const focus =
  "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400";
const button = `min-h-8 cursor-pointer rounded-lg border px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
const neutral =
  "border-gray-200 bg-white text-gray-900 hover:bg-gray-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/[0.06]";
const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the Projects section. */
export const workspacesProjectsTheme = {
  section: "flex flex-col gap-3 px-6 py-4",
  state: "m-0 py-2 text-sm text-gray-600 dark:text-gray-300",
  error:
    "m-0 flex flex-wrap items-center gap-2 rounded-md bg-error-50 px-3 py-2 text-xs text-error-600 dark:bg-error-500/10 dark:text-error-400",
  button: `${button} ${neutral}`,
  iconButton: `${button} ${neutral} inline-flex size-8 items-center justify-center px-0`,
  rowMain: "flex min-w-0 flex-col gap-0.5",
  meta: `m-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 ${muted}`,
  modalBody: "flex flex-col gap-3",
  actions: "flex flex-wrap items-center justify-end gap-2",
  fieldError: "m-0 text-xs text-error-600 dark:text-error-400",
} as const satisfies IHarnessWorkspacesProjectsTheme;
