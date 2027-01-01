/**
 * @module harness-prompt-studio/ui/components/prompt-dialog/theme
 * @description Theme of the Completion prompt dialog.
 */

/**
 * @description Class slots of the Completion prompt dialog
 * @interface IHarnessPromptStudioPromptDialogTheme
 * @property {string} body - the dialog content column.
 * @property {string} hash - the hash row.
 * @property {string} hashLabel - the hash label.
 * @property {string} hashText - the hash value.
 * @property {string} grid - the system, user and output columns.
 * @property {string} section - one text section.
 * @property {string} sectionHeader - heading and copy control row.
 * @property {string} sectionTitle - heading of a section.
 * @property {string} text - the text frame.
 * @property {string} counts - output character and word counts.
 * @property {string} count - one count entry.
 * @property {string} countLabel - label of a count.
 * @property {string} countValue - value of a count.
 */
export interface IHarnessPromptStudioPromptDialogTheme {
  readonly body: string;
  readonly hash: string;
  readonly hashLabel: string;
  readonly hashText: string;
  readonly grid: string;
  readonly section: string;
  readonly sectionHeader: string;
  readonly sectionTitle: string;
  readonly text: string;
  readonly counts: string;
  readonly count: string;
  readonly countLabel: string;
  readonly countValue: string;
}

/**
 * @description Theme of the Completion prompt dialog
 * @const harnessPromptStudioPromptDialogTheme
 * @type {IHarnessPromptStudioPromptDialogTheme}
 */
export const harnessPromptStudioPromptDialogTheme = {
  body: "flex min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  hash: "flex min-w-0 flex-wrap items-center gap-2 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-2 py-1",
  hashLabel: "shrink-0 text-xs font-medium text-[var(--dcf-harness-fg-muted)]",
  hashText: "min-w-0 flex-1 break-all font-mono text-xs text-[var(--dcf-harness-fg)]",
  grid: "grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-3",
  section: "flex min-w-0 flex-col gap-1",
  sectionHeader: "flex min-w-0 items-center justify-between gap-2",
  sectionTitle: "m-0 text-xs font-semibold uppercase tracking-wide text-[var(--dcf-harness-fg-muted)]",
  text: "min-w-0 overflow-auto rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] p-2 text-xs text-[var(--dcf-harness-fg)]",
  counts: "m-0 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4",
  count: "flex min-w-0 flex-col",
  countLabel: "text-[var(--dcf-harness-fg-muted)]",
  countValue: "text-[var(--dcf-harness-fg)]",
} as const satisfies IHarnessPromptStudioPromptDialogTheme;
