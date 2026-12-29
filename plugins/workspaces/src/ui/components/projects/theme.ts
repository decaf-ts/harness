/**
 * @module harness-workspaces/ui/components/projects/theme
 * @description Tailwind class map of the Projects section of the settings.
 */

/** Class slots of the Projects section. */
export interface IHarnessWorkspacesProjectsTheme {
  /** The lines under the name and path of a row. */
  readonly rowMain: string;
  readonly meta: string;
  readonly modalBody: string;
  readonly fieldError: string;
}

const muted = "text-xs text-gray-500 dark:text-gray-400";

/** Theme of the Projects section. */
export const workspacesProjectsTheme = {
  rowMain: "flex min-w-0 flex-col gap-0.5",
  meta: `m-0 flex flex-wrap items-center gap-x-3 gap-y-0.5 ${muted}`,
  modalBody: "flex flex-col gap-3",
  fieldError: "m-0 text-xs text-error-600 dark:text-error-400",
} as const satisfies IHarnessWorkspacesProjectsTheme;
