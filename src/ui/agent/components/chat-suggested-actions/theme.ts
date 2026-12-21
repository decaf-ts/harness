export interface IChatSuggestedActionsTheme {
  readonly root: string;
  readonly title: string;
  readonly grid: string;
  readonly item: string;
}

export const chatSuggestedActionsTheme = {
  root: 'dcf-chat-suggested-actions block w-full text-left text-sm text-[var(--dcf-harness-fg)]',
  title:
    'mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--dcf-harness-fg-muted)]',
  grid: 'm-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2',
  item: 'min-h-11 min-w-[24px] w-full justify-start rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 py-2 text-left text-sm text-[var(--dcf-harness-fg)] transition-colors hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:border-[var(--dcf-harness-color-border)] disabled:bg-[var(--dcf-harness-interactive-active)] disabled:text-[var(--dcf-harness-fg-muted)] motion-reduce:transition-none forced-colors:border-[ButtonText]',
} as const satisfies IChatSuggestedActionsTheme;
