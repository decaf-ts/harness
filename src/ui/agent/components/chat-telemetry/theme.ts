/** Tailwind class slots for the telemetry disclosure and its run summaries. */
export interface IChatTelemetryTheme {
  readonly root: string;
  readonly trigger: string;
  readonly title: string;
  readonly count: string;
  readonly content: string;
  readonly rows: string;
  readonly row: string;
  readonly summary: string;
  readonly run: string;
  readonly duration: string;
  readonly status: string;
  readonly replayed: string;
  readonly nodes: string;
  readonly tokens: string;
  readonly error: string;
  readonly metadata: string;
  readonly meta: string;
  readonly mono: string;
  readonly context: string;
  readonly contextTitle: string;
  readonly json: string;
  readonly empty: string;
  readonly emptyState: string;
  readonly statusTone: Readonly<Record<'queued' | 'running' | 'succeeded' | 'failed', string>>;
  readonly turnRoot: string;
  readonly turnHeader: string;
  readonly turnTrigger: string;
  readonly turnChevron: string;
  readonly turnChevronOpen: string;
  readonly turnLabel: string;
  readonly turnDivider: string;
  readonly turnPanel: string;
  readonly turnGroup: string;
  readonly turnGroupTrigger: string;
  readonly turnGroupLabel: string;
  readonly turnCount: string;
  readonly turnGroupRows: string;
  readonly turnRowWrap: string;
  readonly turnRow: string;
  readonly turnRowLabel: string;
  readonly turnRowChevron: string;
  readonly turnBody: string;
  readonly turnBodyHeader: string;
  readonly turnPre: string;
  readonly turnError: string;
  readonly turnErrorTitleRow: string;
  readonly turnErrorTitle: string;
  readonly turnErrorMessage: string;
  readonly turnRetry: string;
  readonly turnSrOnly: string;
}

/** Tailwind theme for the telemetry disclosure. */
export const chatTelemetryTheme = {
  root: 'dcf-chat-telemetry block min-w-0 rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] text-[var(--dcf-harness-fg)] shadow-theme-xs',
  trigger:
    'dcf-touch-target flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] text-[var(--dcf-harness-fg-muted)]',
  title: 'flex-1 font-semibold',
  count: 'rounded-full bg-[var(--dcf-harness-bg-2)] px-2 py-0.5 text-xs',
  content: 'border-t border-[var(--dcf-harness-color-border)] p-3',
  rows: 'm-0 list-none space-y-3 p-0',
  row: 'min-w-0 border-b border-[var(--dcf-harness-color-border)] pb-3 last:border-0',
  summary: 'flex flex-wrap items-center gap-x-3 gap-y-1 text-xs',
  run: 'font-mono font-semibold text-[var(--dcf-harness-fg)]',
  duration: 'text-[var(--dcf-harness-fg-muted)]',
  status: 'text-[var(--dcf-harness-fg-muted)]',
  replayed:
    'rounded-full bg-[var(--dcf-harness-interactive-active)] px-2 py-0.5 text-[var(--dcf-harness-fg)]',
  nodes: 'text-[var(--dcf-harness-fg-muted)]',
  tokens: 'text-[var(--dcf-harness-fg-muted)]',
  error: 'mt-2 text-sm text-[var(--dcf-harness-color-text-danger)]',
  metadata: 'mt-2 grid gap-2 sm:grid-cols-2',
  meta: 'grid grid-cols-[auto_1fr] gap-2 text-xs',
  mono: 'font-mono',
  context: 'mt-2',
  contextTitle: 'text-xs font-semibold',
  json: 'mt-1 max-h-48 overflow-auto rounded-lg bg-[var(--dcf-harness-bg)] p-2 font-mono text-xs focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2',
  empty: 'py-2',
  emptyState: 'border-0! bg-transparent! shadow-none!',
  statusTone: {
    queued: 'text-[var(--dcf-harness-fg-muted)]',
    running: 'text-[var(--dcf-harness-fg)]',
    succeeded: 'text-[var(--dcf-harness-color-text-success)]',
    failed: 'text-[var(--dcf-harness-color-text-danger)]',
  },
  turnRoot: 'dcf-chat-telemetry-turn min-w-0',
  turnHeader: 'flex min-w-0 flex-col pb-2',
  turnTrigger:
    'inline-flex h-7 min-h-0 min-w-0 max-w-full items-center gap-1.5 rounded-none border-0 bg-transparent p-0 text-left text-[length:calc(var(--dcf-font-size)*12/14)] leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg-muted)] transition-colors duration-100 ease-out hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-primary)] motion-reduce:transition-none forced-colors:focus-visible:outline-[Highlight]',
  turnChevron:
    'inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)] transition-transform duration-100 ease-out motion-reduce:transition-none',
  turnChevronOpen: '[transform:rotate(90deg)]',
  turnLabel: 'min-w-0 whitespace-nowrap text-[length:calc(var(--dcf-font-size)*12/14)] leading-[calc(var(--dcf-font-size)*20/14)]',
  turnDivider: 'h-px w-full bg-[var(--dcf-harness-color-border)]',
  turnPanel: 'flex min-w-0 flex-col gap-2 pt-2',
  turnGroup: 'flex min-w-0 flex-col',
  turnGroupTrigger:
    'inline-flex h-7 min-h-0 min-w-0 max-w-full items-center gap-1.5 rounded-none border-0 bg-transparent p-0 text-left text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg-muted)] transition-colors duration-100 ease-out hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-primary)] motion-reduce:transition-none forced-colors:focus-visible:outline-[Highlight]',
  turnGroupLabel: 'min-w-0 whitespace-nowrap text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*20/14)] font-medium',
  turnCount: 'rounded-full bg-[var(--dcf-harness-bg-2)] px-1.5 text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)]',
  turnGroupRows: 'flex min-w-0 flex-col',
  turnRowWrap: 'flex min-w-0 flex-col',
  turnRow:
    'inline-flex h-7 min-h-0 min-w-0 max-w-full items-center justify-between gap-2 rounded-none border-0 bg-transparent p-0 text-left text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)] transition-colors duration-100 ease-out hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-primary)] motion-reduce:transition-none forced-colors:focus-visible:outline-[Highlight]',
  turnRowLabel: 'min-w-0 flex-1 truncate whitespace-nowrap text-left text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*20/14)]',
  turnRowChevron:
    'inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)] transition-transform duration-100 ease-out motion-reduce:transition-none',
  turnBody:
    'my-1 min-w-0 overflow-hidden rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)]',
  turnBodyHeader:
    'border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-3 py-1.5 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)]',
  turnPre:
    'm-0 max-h-[141px] overflow-auto px-3 py-2 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] whitespace-pre-wrap text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-primary)] forced-colors:focus-visible:outline-[Highlight]',
  turnError: 'mt-2 flex w-full min-w-0 flex-col items-start gap-1.5',
  turnErrorTitleRow: 'inline-flex items-center gap-1.5 text-[var(--dcf-harness-color-danger)]',
  turnErrorTitle: 'text-xs font-medium leading-[calc(var(--dcf-font-size)*16/14)]',
  turnErrorMessage:
    'm-0 w-full whitespace-pre-wrap break-words rounded-[8px] bg-[var(--dcf-harness-bg-1)] px-3 py-2 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)]',
  turnRetry:
    'inline-flex h-7 w-fit items-center gap-1.5 rounded-lg bg-transparent px-2.5 text-xs leading-none text-[var(--dcf-harness-fg-muted)] transition-colors duration-100 ease-out hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-primary)] motion-reduce:transition-none forced-colors:border-[ButtonText]',
  turnSrOnly: 'sr-only',
} as const satisfies IChatTelemetryTheme;
