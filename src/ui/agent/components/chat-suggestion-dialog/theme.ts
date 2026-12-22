/** Utility classes used by the suggestion dialog. */
export interface IChatSuggestionDialogTheme {
  readonly root: string;
  readonly panel: string;
  readonly header: string;
  readonly title: string;
  readonly closeButton: string;
  readonly description: string;
  readonly suggestion: string;
  readonly actions: string;
  readonly secondaryAction: string;
  readonly primaryAction: string;
  readonly primaryActionDisabled: string;
}

export const chatSuggestionDialogTheme = {
  root: 'dcf-chat-suggestion-dialog fixed inset-0 z-50 flex items-center justify-center bg-[var(--dcf-harness-alias-surface-scrim)] p-4',
  panel:
    'w-full max-w-lg rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-5 text-[var(--dcf-harness-fg)] shadow-xl outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  header: 'flex items-start justify-between gap-4',
  title: 'm-0 text-lg font-semibold',
  closeButton:
    'inline-flex min-h-6 min-w-6 items-center justify-center rounded-md text-[var(--dcf-harness-fg-muted)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  description: 'mt-3 text-sm leading-relaxed text-[var(--dcf-harness-fg-muted)]',
  suggestion:
    'my-4 rounded-lg border-l-4 border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-bg)] p-3 text-sm leading-relaxed',
  actions: 'mt-5 flex justify-end gap-2',
  secondaryAction:
    'min-h-6 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 py-1 text-sm font-medium text-[var(--dcf-harness-fg)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  primaryAction:
    'min-h-6 rounded-md bg-[var(--dcf-harness-color-primary)] px-3 py-1 text-sm font-semibold text-[var(--dcf-harness-color-primary-contrast)] outline-none hover:bg-[var(--dcf-harness-color-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  primaryActionDisabled:
    'min-h-6 rounded-md bg-[var(--dcf-harness-bg-2)] px-3 py-1 text-sm font-semibold text-[var(--dcf-harness-fg-muted)] outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-color-border)] disabled:cursor-not-allowed',
} as const satisfies IChatSuggestionDialogTheme;
