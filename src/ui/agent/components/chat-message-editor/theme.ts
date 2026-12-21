/** Tailwind class slots for the inline message editor. */
export interface IChatMessageEditorTheme {
  readonly root: string;
  readonly input: string;
  readonly actions: string;
  readonly save: string;
  readonly cancel: string;
  readonly error: string;
}

/** Tailwind theme for the inline message editor. */
export const chatMessageEditorTheme = {
  root: 'dcf-chat-message-editor block min-w-0 space-y-2',
  input: '',
  actions: 'flex flex-wrap justify-end gap-2',
  save: 'dcf-touch-target inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--dcf-harness-color-primary)] px-3 py-2 text-sm font-semibold text-[var(--dcf-harness-color-primary-contrast)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 forced-colors:focus-visible:outline-[Highlight]',
  cancel:
    'dcf-touch-target inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 py-2 text-sm text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 forced-colors:focus-visible:outline-[Highlight]',
  error: 'text-sm text-[var(--dcf-harness-color-text-danger)]',
} as const satisfies IChatMessageEditorTheme;
