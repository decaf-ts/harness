export interface IChatHeaderTheme {
  readonly root: string;
  readonly heading: string;
  readonly title: string;
  readonly namespaces: string;
  readonly namespacesLabel: string;
  readonly namespaceChip: string;
  readonly actions: string;
  readonly action: string;
  readonly badge: string;
}

export const chatHeaderTheme = {
  root: 'dcf-chat-header flex min-w-0 flex-wrap items-center justify-between gap-3',
  heading: 'flex min-w-0 flex-wrap items-center gap-3',
  title: 'm-0 text-base font-semibold text-[var(--dcf-harness-fg)]',
  namespaces: 'flex flex-wrap items-center gap-2',
  namespacesLabel:
    'text-xs font-semibold uppercase tracking-wider text-[var(--dcf-harness-fg-muted)]',
  namespaceChip:
    'rounded-full border border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] px-2 py-1 text-xs text-[var(--dcf-harness-fg)]',
  actions: 'flex flex-wrap items-center gap-2',
  action:
    'dcf-touch-target inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 text-sm font-medium text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
  badge:
    'inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[var(--dcf-harness-color-primary)] px-1 text-xs font-bold text-[var(--dcf-harness-color-primary-contrast)]',
} as const satisfies IChatHeaderTheme;
