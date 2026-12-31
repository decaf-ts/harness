/**
 * @module harness-workspaces/ui/components/checks/theme
 * @description Tailwind class map of the Checks section of the settings.
 */
/** Class slots of the Checks section. */
export interface IHarnessWorkspacesChecksTheme {
  /** Root of the right panel tab: the one scroll of the tab. */
  readonly panel: string;
  /** A muted line of the section (the text over the cards and the helpers of a window). */
  readonly hint: string;
  /** The link to the settings page, beside or under a line. */
  readonly link: string;
  /** The facts of a check under its command. */
  readonly meta: string;
  /** The body of a window. */
  readonly modalBody: string;
  /** One field of the window: label, control, help and error one under the other. */
  readonly field: string;
  /** The message of one field of the window. */
  readonly fieldError: string;
  /** The row of Run all or Stop at the end of the checks card. */
  readonly actions: string;
  /** Show more, the wait and the failure, after the rows of the history. */
  readonly state: string;
}

const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the Checks section. */
export const workspacesChecksTheme = {
  panel: "flex h-full min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain p-3",
  hint: `m-0 ${muted}`,
  link: "underline",
  meta: `m-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 ${muted}`,
  modalBody: "flex flex-col gap-3",
  field: "flex flex-col gap-1.5",
  fieldError: "m-0 text-xs text-error-600 dark:text-error-400",
  actions: "flex flex-wrap justify-end gap-2",
  state: "px-6 py-4",
} as const satisfies IHarnessWorkspacesChecksTheme;

/** Color of the badge of a result, by the result of its last run. */
export type WorkspacesCheckResultColor = "primary" | "success" | "error" | "warning" | "light";

