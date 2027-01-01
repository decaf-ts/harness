/**
 * @module harness-prompt-studio/ui/components/completion-card/theme
 * @description Theme of the Prompt Studio completion card.
 */

/**
 * @description Class slots of the completion card
 * @interface IHarnessPromptStudioCompletionCardTheme
 * @property {string} root - the card surface.
 * @property {string} header - the header row with model, status and time.
 * @property {string} model - the model text.
 * @property {string} status - the status badge wrap.
 * @property {string} actions - the status and cancel group of the header.
 * @property {string} time - the relative time.
 * @property {string} output - the output text.
 * @property {string} error - the error text.
 * @property {string} meta - the metadata list.
 * @property {string} metaItem - one metadata entry.
 * @property {string} metaLabel - the label of a metadata entry.
 * @property {string} metaValue - the value of a metadata entry.
 * @property {string} params - the sent parameters line.
 */
export interface IHarnessPromptStudioCompletionCardTheme {
  readonly root: string;
  readonly header: string;
  readonly model: string;
  readonly status: string;
  readonly actions: string;
  readonly time: string;
  readonly output: string;
  readonly error: string;
  readonly meta: string;
  readonly metaItem: string;
  readonly metaLabel: string;
  readonly metaValue: string;
  readonly params: string;
}

export const harnessPromptStudioCompletionCardTheme = {
  root: "flex w-full min-w-0 flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-surface)] p-3 text-sm text-[var(--dcf-harness-fg)]",
  header: "flex min-w-0 flex-wrap items-center justify-between gap-2",
  model: "min-w-0 truncate font-medium text-[var(--dcf-harness-fg)]",
  status: "inline-flex shrink-0 items-center",
  actions: "flex shrink-0 items-center gap-2",
  time: "shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  output:
    "m-0 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-[var(--dcf-harness-bg-subtle)] p-2 text-sm text-[var(--dcf-harness-fg)]",
  error: "m-0 whitespace-pre-wrap break-words text-sm text-error-600 dark:text-error-400",
  meta: "m-0 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3",
  metaItem: "flex min-w-0 flex-col",
  metaLabel: "text-[var(--dcf-harness-fg-muted)]",
  metaValue: "truncate text-[var(--dcf-harness-fg)]",
  params: "m-0 break-words text-xs text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessPromptStudioCompletionCardTheme;
