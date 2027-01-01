/**
 * @module harness-prompt-studio/ui/components/dataset/theme
 * @description Theme of the dataset page of Prompt Studio.
 */

/**
 * @description Class slots of the dataset page
 * @interface IHarnessPromptStudioDatasetTheme
 * @property {string} root - the page grid.
 * @property {string} header - the title row.
 * @property {string} title - the dataset name.
 * @property {string} actions - header action group.
 * @property {string} column - one column of the page.
 * @property {string} card - a section card.
 * @property {string} sectionTitle - a section heading.
 * @property {string} stats - the statistics row.
 * @property {string} statLabel - one statistic label.
 * @property {string} statValue - one statistic value.
 * @property {string} field - one form field.
 * @property {string} hint - helper text under a field.
 * @property {string} preview - the wrapped first item preview.
 * @property {string} previewText - the preview text.
 * @property {string} toggle - a collapsible section toggle.
 * @property {string} templateSection - a template group.
 * @property {string} prompts - the prompts-using-it list.
 * @property {string} promptLink - one prompt link button.
 * @property {string} note - a muted note.
 * @property {string} alert - an error line.
 * @property {string} item - one item card.
 * @property {string} itemHeader - the item header row.
 * @property {string} itemTitle - the item name.
 * @property {string} itemActions - the item action group.
 * @property {string} itemTokens - the item token count.
 * @property {string} itemVersion - the item version mark.
 * @property {string} itemBody - the item editor container.
 * @property {string} wrap - prefix/suffix line around the editor.
 * @property {string} iconButton - an icon-only control.
 * @property {string} modalBody - body of a confirmation window.
 */
export interface IHarnessPromptStudioDatasetTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly actions: string;
  readonly column: string;
  readonly card: string;
  readonly sectionTitle: string;
  readonly stats: string;
  readonly statLabel: string;
  readonly statValue: string;
  readonly field: string;
  readonly hint: string;
  readonly preview: string;
  readonly previewText: string;
  readonly toggle: string;
  readonly templateSection: string;
  readonly prompts: string;
  readonly promptLink: string;
  readonly note: string;
  readonly alert: string;
  readonly item: string;
  readonly itemHeader: string;
  readonly itemTitle: string;
  readonly itemActions: string;
  readonly itemTokens: string;
  readonly itemVersion: string;
  readonly itemBody: string;
  readonly wrap: string;
  readonly iconButton: string;
  readonly modalBody: string;
}

export const harnessPromptStudioDatasetTheme = {
  root: "flex min-h-0 w-full min-w-0 flex-1 flex-col gap-3 overflow-auto p-3 text-sm text-[var(--dcf-harness-fg)]",
  header: "flex min-w-0 flex-wrap items-center gap-2",
  title: "m-0 min-w-0 flex-1 truncate text-base font-semibold text-[var(--dcf-harness-fg)]",
  actions: "flex shrink-0 flex-wrap items-center gap-2",
  column: "flex min-w-0 flex-1 flex-col gap-3",
  card: "flex min-w-0 flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-3",
  sectionTitle: "m-0 text-sm font-semibold text-[var(--dcf-harness-fg)]",
  stats: "flex min-w-0 flex-wrap items-center gap-x-6 gap-y-1",
  statLabel: "text-xs text-[var(--dcf-harness-fg-muted)]",
  statValue: "ml-1 text-xs font-medium text-[var(--dcf-harness-fg)]",
  field: "flex min-w-0 flex-1 flex-col gap-1",
  hint: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  preview: "flex min-w-0 flex-col gap-1 rounded-md border border-dashed border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] p-2",
  previewText: "m-0 whitespace-pre-wrap break-words text-xs text-[var(--dcf-harness-fg)]",
  toggle: "flex w-full items-center gap-2 rounded-md p-1 text-left text-xs font-medium text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  templateSection: "flex min-w-0 flex-col gap-2",
  prompts: "flex min-w-0 flex-col items-start gap-1",
  promptLink: "text-left text-xs text-[var(--dcf-harness-color-brand-primary)] underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  note: "m-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  alert: "m-0 rounded-md border border-[var(--dcf-harness-color-danger,var(--dcf-harness-color-border))] p-2 text-xs text-[var(--dcf-harness-fg)]",
  item: "flex min-w-0 flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] p-2",
  itemHeader: "flex min-w-0 flex-wrap items-center gap-1",
  itemTitle: "min-w-0 flex-1 truncate text-xs font-medium text-[var(--dcf-harness-fg)]",
  itemActions: "flex shrink-0 items-center gap-0.5",
  itemTokens: "shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  itemVersion: "shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  itemBody: "flex min-w-0 flex-col gap-1",
  wrap: "m-0 whitespace-pre-wrap break-words text-xs text-[var(--dcf-harness-fg-muted)]",
  iconButton:
    "inline-flex size-[calc(var(--dcf-control-height)*0.75)] items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  modalBody: "flex w-full min-w-0 flex-col gap-3",
} as const satisfies IHarnessPromptStudioDatasetTheme;
