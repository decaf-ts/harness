/** Tailwind class slots rendered by the chat tool orders component. */
export interface IChatToolOrdersTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly count: string;
  readonly list: string;
  readonly item: string;
  readonly row: string;
  readonly thumb: string;
  readonly image: string;
  readonly details: string;
  readonly name: string;
  readonly date: string;
  readonly status: string;
  readonly id: string;
  readonly empty: string;
}

/** Tailwind theme for {@link DcfChatToolOrdersComponent}. */
export const chatToolOrdersTheme = {
  root: 'dcf-chat-tool-orders block min-w-0 overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] text-[var(--dcf-harness-fg)] shadow-theme-xs',
  header:
    'flex items-center gap-2 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 py-2',
  title: 'm-0 flex-1 text-sm font-semibold text-[var(--dcf-harness-fg)]',
  count:
    'ml-auto min-w-6 rounded-full border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-2 py-0.5 text-center text-xs text-[var(--dcf-harness-fg-muted)]',
  list: 'm-0 list-none p-0',
  item: 'border-t border-dashed border-[var(--dcf-harness-color-border)] first:border-t-0',
  row: 'dcf-touch-target flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  thumb:
    'flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg-muted)]',
  image: 'h-full w-full object-cover',
  details: 'flex min-w-0 flex-1 flex-col gap-0.5',
  name: 'break-words text-sm font-semibold text-[var(--dcf-harness-fg)]',
  date: 'text-xs text-[var(--dcf-harness-fg-muted)]',
  status:
    'ml-auto rounded-full border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-2 py-0.5 text-xs uppercase tracking-wide text-[var(--dcf-harness-fg-muted)]',
  id: 'whitespace-nowrap font-mono text-xs text-[var(--dcf-harness-fg-muted)] max-[420px]:hidden',
  empty: 'block',
} as const satisfies IChatToolOrdersTheme;
