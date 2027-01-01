/**
 * @module harness-prompt-studio/ui/components/project-settings/theme
 * @description Theme of the project panel of Prompt Studio.
 */

/**
 * @description Class slots of the project panel
 * @interface IHarnessPromptStudioProjectSettingsTheme
 * @property {string} root - the panel column.
 * @property {string} section - one block of the panel.
 * @property {string} heading - section heading.
 * @property {string} row - one row of the panel.
 * @property {string} field - a text field wrapper.
 * @property {string} label - a field caption.
 * @property {string} value - a read-only value.
 * @property {string} alert - a refusal line.
 * @property {string} actions - buttons row.
 */
export interface IHarnessPromptStudioProjectSettingsTheme {
  readonly root: string;
  readonly section: string;
  readonly heading: string;
  readonly row: string;
  readonly field: string;
  readonly label: string;
  readonly value: string;
  readonly alert: string;
  readonly actions: string;
}

export const harnessPromptStudioProjectSettingsTheme = {
  root: "flex w-full min-w-0 flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  section: "flex w-full min-w-0 flex-col gap-2",
  heading: "m-0 text-sm font-medium text-[var(--dcf-harness-fg)]",
  row: "flex w-full min-w-0 flex-wrap items-end gap-2",
  field: "min-w-0 flex-1",
  label: "text-xs text-[var(--dcf-harness-fg-muted)]",
  value: "min-w-0 break-all text-sm text-[var(--dcf-harness-fg)]",
  alert:
    "m-0 rounded-md border border-error-500/40 bg-error-500/10 px-2 py-1 text-xs text-error-600 dark:text-error-400",
  actions: "flex flex-wrap items-center gap-2",
} as const satisfies IHarnessPromptStudioProjectSettingsTheme;
