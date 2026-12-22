/**
 * @module agent/components/chat-history-item/theme
 * @description Tailwind class slots for a conversation history row.
 */
export interface IChatHistoryItemTheme {
  readonly root: string;
  readonly defaultState: string;
  readonly active: string;
  readonly confirming: string;
  readonly row: string;
  readonly main: string;
  readonly icon: string;
  readonly body: string;
  readonly title: string;
  readonly preview: string;
  readonly meta: string;
  readonly time: string;
  readonly count: string;
  readonly visibility: string;
  readonly visibilityDot: string;
  readonly delete: string;
  readonly confirm: string;
  readonly confirmText: string;
  readonly confirmActions: string;
  readonly confirmDelete: string;
  readonly cancel: string;
}

/** Tailwind classes used by the history item template. */
export const chatHistoryItemTheme = {
  root: 'dcf-chat-history-item rounded-lg border transition-colors motion-reduce:transition-none hover:bg-[var(--dcf-harness-interactive-hover)] focus-within:bg-[var(--dcf-harness-interactive-active)]',
  defaultState: 'border-transparent',
  active: 'border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] forced-colors:outline-1 forced-colors:outline-[Highlight] forced-colors:outline-offset-[-1px]',
  confirming: 'border-[var(--dcf-harness-color-border)]',
  row: 'flex items-start gap-1 p-1',
  main: 'flex min-h-11 min-w-11 flex-1 items-start justify-start gap-2 rounded-lg p-2 text-left focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
  icon: 'mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
  body: 'flex min-w-0 flex-1 flex-col gap-0.5',
  title: 'truncate text-sm font-semibold text-[var(--dcf-harness-fg)]',
  preview: 'truncate text-xs text-[var(--dcf-harness-fg-muted)]',
  meta: 'mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--dcf-harness-fg-muted)]',
  time: 'min-w-0',
  count: 'min-w-0',
  visibility: 'inline-flex items-center gap-1 lowercase',
  visibilityDot: 'h-2 w-2 rounded-full bg-[var(--dcf-harness-fg-muted)]',
  delete:
    'dcf-touch-target mt-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-bg-2)] hover:text-[var(--dcf-harness-color-text-danger)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
  confirm:
    'm-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-2',
  confirmText: 'm-0 text-sm text-[var(--dcf-harness-fg)]',
  confirmActions: 'flex gap-2',
  confirmDelete:
    'min-h-11 min-w-11 rounded-md bg-[var(--dcf-harness-color-danger)] px-3 text-sm font-semibold text-[var(--dcf-harness-alias-text-on-danger)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-danger)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
  cancel:
    'min-h-11 min-w-11 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 text-sm text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
} as const satisfies IChatHistoryItemTheme;
