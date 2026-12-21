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
  root: 'dcf-chat-telemetry block min-w-0 rounded-xl border border-gray-200 bg-white text-gray-700 shadow-theme-xs dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300',
  trigger:
    'dcf-touch-target flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] dark:text-gray-200 dark:focus-visible:outline-primary-300',
  title: 'flex-1 font-semibold',
  count: 'rounded-full bg-gray-100 px-2 py-0.5 text-xs dark:bg-gray-800',
  content: 'border-t border-gray-200 p-3 dark:border-gray-700',
  rows: 'm-0 list-none space-y-3 p-0',
  row: 'min-w-0 border-b border-gray-100 pb-3 last:border-0 dark:border-gray-800',
  summary: 'flex flex-wrap items-center gap-x-3 gap-y-1 text-xs',
  run: 'font-mono font-semibold text-gray-800 dark:text-gray-100',
  duration: 'text-gray-600 dark:text-gray-300',
  status: 'text-gray-600 dark:text-gray-300',
  replayed:
    'rounded-full bg-primary-50 px-2 py-0.5 text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-300',
  nodes: 'text-gray-500 dark:text-gray-400',
  tokens: 'text-gray-500 dark:text-gray-400',
  error: 'mt-2 text-sm text-danger-shade dark:text-danger-tint',
  metadata: 'mt-2 grid gap-2 sm:grid-cols-2',
  meta: 'grid grid-cols-[auto_1fr] gap-2 text-xs',
  mono: 'font-mono',
  context: 'mt-2',
  contextTitle: 'text-xs font-semibold',
  json: 'mt-1 max-h-48 overflow-auto rounded-lg bg-gray-50 p-2 font-mono text-xs focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2 dark:bg-gray-800 dark:focus-visible:outline-primary-300',
  empty: 'py-2',
  statusTone: {
    queued: 'text-gray-600 dark:text-gray-300',
    running: 'text-primary-700 dark:text-primary-300',
    succeeded: 'text-success-700 dark:text-success-tint',
    failed: 'text-danger-shade dark:text-danger-tint',
  },
  turnRoot: 'dcf-chat-telemetry-turn min-w-0',
  turnHeader: 'flex min-w-0 flex-col pb-2',
  turnTrigger:
    'inline-flex h-7 min-h-0 min-w-0 max-w-full items-center gap-1.5 rounded-none border-0 bg-transparent p-0 text-left text-sm leading-5 text-[var(--dcf-harness-fg-muted)] transition-colors duration-100 ease-out hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-logo)] motion-reduce:transition-none forced-colors:focus-visible:outline-[Highlight]',
  turnChevron:
    'inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)] transition-transform duration-100 ease-out motion-reduce:transition-none',
  turnChevronOpen: '[transform:rotate(90deg)]',
  turnLabel: 'min-w-0 whitespace-nowrap text-sm leading-5',
  turnDivider: 'h-px w-full bg-[var(--dcf-harness-color-border)]',
  turnPanel: 'flex min-w-0 flex-col gap-2 pt-2',
  turnGroup: 'flex min-w-0 flex-col',
  turnGroupTrigger:
    'inline-flex h-7 min-h-0 min-w-0 max-w-full items-center gap-1.5 rounded-none border-0 bg-transparent p-0 text-left text-[13px] leading-5 text-[var(--dcf-harness-fg-muted)] transition-colors duration-100 ease-out hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-logo)] motion-reduce:transition-none forced-colors:focus-visible:outline-[Highlight]',
  turnGroupLabel: 'min-w-0 whitespace-nowrap text-[13px] leading-5 font-medium',
  turnCount: 'rounded-full bg-[var(--dcf-harness-bg-2)] px-1.5 text-xs leading-4 text-[var(--dcf-harness-fg-muted)]',
  turnGroupRows: 'flex min-w-0 flex-col',
  turnRowWrap: 'flex min-w-0 flex-col',
  turnRow:
    'inline-flex h-7 min-h-0 min-w-0 max-w-full items-center justify-between gap-2 rounded-none border-0 bg-transparent p-0 text-left text-[13px] leading-5 text-[var(--dcf-harness-fg)] transition-colors duration-100 ease-out hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-logo)] motion-reduce:transition-none forced-colors:focus-visible:outline-[Highlight]',
  turnRowLabel: 'min-w-0 flex-1 truncate whitespace-nowrap text-left text-[13px] leading-5',
  turnRowChevron:
    'inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)] transition-transform duration-100 ease-out motion-reduce:transition-none',
  turnBody:
    'my-1 min-w-0 overflow-hidden rounded-[10px] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)]',
  turnBodyHeader:
    'border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-3 py-1.5 font-mono text-xs leading-5 text-[var(--dcf-harness-fg)]',
  turnPre:
    'm-0 max-h-[141px] overflow-auto px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-logo)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-logo)] forced-colors:focus-visible:outline-[Highlight]',
  turnError: 'mt-2 flex w-full min-w-0 flex-col items-start gap-1.5',
  turnErrorTitleRow: 'inline-flex items-center gap-1.5 text-[var(--dcf-harness-color-danger)]',
  turnErrorTitle: 'text-xs font-medium leading-4',
  turnErrorMessage:
    'm-0 w-full whitespace-pre-wrap break-words rounded-[8px] bg-[var(--dcf-harness-bg-1)] px-3 py-2 font-mono text-xs leading-5 text-[var(--dcf-harness-fg)]',
  turnRetry:
    'inline-flex h-7 w-fit items-center gap-1.5 rounded-lg bg-transparent px-2.5 text-xs leading-none text-[var(--dcf-harness-fg-muted)] transition-colors duration-100 ease-out hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] dark:focus-visible:outline-[var(--dcf-harness-color-brand-logo)] motion-reduce:transition-none forced-colors:border-[ButtonText]',
  turnSrOnly: 'sr-only',
} as const satisfies IChatTelemetryTheme;
