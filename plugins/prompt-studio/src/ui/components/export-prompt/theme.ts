/**
 * @module harness-prompt-studio/ui/components/export-prompt/theme
 * @description Theme of the export prompt dialog of Prompt Studio.
 */

/**
 * @description Class slots of the export prompt dialog
 * @interface IHarnessPromptStudioExportPromptTheme
 * @property {string} root - the dialog body column.
 * @property {string} section - one question block.
 * @property {string} label - the question text.
 * @property {string} group - the choices row.
 * @property {string} chip - one choice button.
 * @property {string} chipActive - the selected choice button.
 * @property {string} alert - the refusal line.
 */
export interface IHarnessPromptStudioExportPromptTheme {
  readonly root: string;
  readonly section: string;
  readonly label: string;
  readonly group: string;
  readonly chip: string;
  readonly chipActive: string;
  readonly alert: string;
}

export const harnessPromptStudioExportPromptTheme = {
  root: "flex w-full min-w-0 flex-col gap-4 text-sm text-[var(--dcf-harness-fg)]",
  section: "flex w-full min-w-0 flex-col gap-2",
  label: "m-0 text-sm font-medium text-[var(--dcf-harness-fg)]",
  group: "flex flex-wrap items-center gap-1",
  chip:
    "inline-flex items-center gap-1 rounded-md border border-[var(--dcf-harness-color-border)] px-2 py-1 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  chipActive:
    "border-[var(--dcf-harness-color-brand-primary)] bg-[var(--dcf-harness-bg-2)] font-medium text-[var(--dcf-harness-fg)]",
  alert:
    "m-0 rounded-md border border-error-500/40 bg-error-500/10 px-2 py-1 text-xs text-error-600 dark:text-error-400",
} as const satisfies IHarnessPromptStudioExportPromptTheme;
