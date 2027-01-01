/**
 * @module harness-prompt-studio/ui/components/workspace/theme
 * @description Theme of the Prompt Studio workspace.
 */

/**
 * @description Class slots of the Prompt Studio workspace
 * @interface IHarnessPromptStudioWorkspaceTheme
 * @property {string} root - the two-column workspace.
 * @property {string} side - the side menu column.
 * @property {string} main - the editor column.
 * @property {string} header - the prompt title row.
 * @property {string} title - the prompt name.
 * @property {string} actions - the action buttons of the header.
 * @property {string} notice - stale revision notice.
 * @property {string} alert - error line.
 * @property {string} completions - the completions section.
 * @property {string} sectionTitle - completions heading.
 * @property {string} sectionHead - heading row with the total and the list actions.
 * @property {string} total - the matching completion count.
 * @property {string} filterBar - search, grade, mode and format controls row.
 * @property {string} search - the completion search field.
 * @property {string} group - a group of related filter controls.
 * @property {string} chip - one filter, mode or format toggle.
 * @property {string} chipActive - the chosen or active filter toggle.
 * @property {string} dialogText - confirmation text in a dialog.
 * @property {string} pager - pagination row of the completions.
 * @property {string} pagerPage - page indicator of the completions.
 * @property {string} empty - empty column message.
 * @property {string} note - muted note.
 * @property {string} datasetOption - one dataset row of the select dataset window.
 * @property {string} datasetOptionActive - the chosen dataset row.
 * @property {string} datasetCount - item count of a dataset row.
 */
export interface IHarnessPromptStudioWorkspaceTheme {
  readonly root: string;
  readonly side: string;
  readonly main: string;
  readonly header: string;
  readonly title: string;
  readonly actions: string;
  readonly notice: string;
  readonly alert: string;
  readonly completions: string;
  readonly sectionTitle: string;
  readonly sectionHead: string;
  readonly total: string;
  readonly filterBar: string;
  readonly search: string;
  readonly group: string;
  readonly chip: string;
  readonly chipActive: string;
  readonly dialogText: string;
  readonly pager: string;
  readonly pagerPage: string;
  readonly empty: string;
  readonly note: string;
  readonly datasetOption: string;
  readonly datasetOptionActive: string;
  readonly datasetCount: string;
}

export const harnessPromptStudioWorkspaceTheme = {
  root: "flex h-full min-h-0 w-full min-w-0 flex-col overflow-y-auto text-sm text-[var(--dcf-harness-fg)] md:flex-row md:overflow-hidden",
  side: "flex w-full shrink-0 flex-col overflow-y-auto border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-3 md:w-72 md:border-r md:border-b-0",
  main: "flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4",
  header: "flex min-w-0 flex-wrap items-center justify-between gap-2",
  title: "m-0 min-w-0 truncate text-base font-semibold text-[var(--dcf-harness-fg)]",
  actions: "flex shrink-0 items-center gap-2",
  notice:
    "m-0 rounded-md border border-warning-500/40 bg-warning-500/10 px-2 py-1 text-xs text-warning-700 dark:text-warning-400",
  alert:
    "m-0 rounded-md border border-error-500/40 bg-error-500/10 px-2 py-1 text-xs text-error-600 dark:text-error-400",
  completions: "flex min-w-0 flex-col gap-2",
  sectionTitle: "m-0 text-sm font-semibold text-[var(--dcf-harness-fg)]",
  sectionHead: "flex min-w-0 flex-wrap items-center justify-between gap-2",
  total: "text-xs text-[var(--dcf-harness-fg-muted)]",
  filterBar: "flex min-w-0 flex-wrap items-center gap-2",
  search: "min-w-0 flex-1 basis-48",
  group: "flex flex-wrap items-center gap-1",
  chip: "inline-flex items-center gap-1 rounded-md border border-[var(--dcf-harness-color-border)] px-2 py-1 text-xs text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-bg-2)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  chipActive: "border-[var(--dcf-harness-color-brand-primary)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg)]",
  dialogText: "m-0 text-sm text-[var(--dcf-harness-fg)]",
  pager: "flex flex-wrap items-center justify-between gap-2",
  pagerPage: "text-xs text-[var(--dcf-harness-fg-muted)]",
  empty: "flex min-h-48 flex-1 items-center justify-center p-6 text-sm text-[var(--dcf-harness-fg-muted)]",
  note: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  datasetOption:
    "flex w-full min-w-0 items-center justify-between gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-sm text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-bg-2)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  datasetOptionActive:
    "border-[var(--dcf-harness-color-brand-primary)] bg-[var(--dcf-harness-bg-2)]",
  datasetCount: "shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessPromptStudioWorkspaceTheme;
