import type { AgentChatToolCallState } from '../../../shared/types';

/** Tailwind class slots for the tool-call card. */
export interface IChatToolTheme {
  readonly root: string;
  readonly header: string;
  readonly icon: string;
  readonly heading: string;
  readonly name: string;
  readonly toolName: string;
  readonly status: string;
  readonly trigger: string;
  readonly error: string;
  readonly content: string;
  readonly pane: string;
  readonly paneTitle: string;
  readonly json: string;
  readonly state: Readonly<Record<AgentChatToolCallState, string>>;
  readonly tone: Readonly<Record<AgentChatToolCallState, string>>;
  readonly statusIcon: Readonly<Record<AgentChatToolCallState, string>>;
  readonly row: string;
  readonly rowButton: string;
  readonly rowIcon: string;
  readonly rowLabel: string;
  readonly rowTarget: string;
  readonly rowRunning: string;
  readonly rowFailed: string;
  readonly rowChevron: string;
  readonly rowChevronOpen: string;
  readonly rowBody: string;
  readonly bodyCard: string;
  readonly bodyHeader: string;
  readonly bodyCode: string;
  readonly bodyLabel: string;
  readonly bodyJson: string;
  readonly diffHeader: string;
  readonly diffPath: string;
  readonly diffCounts: string;
  readonly diffCountAdd: string;
  readonly diffCountRemove: string;
  readonly diffLine: string;
  readonly diffAdd: string;
  readonly diffRemove: string;
  readonly subagentRow: string;
  readonly subagentIcon: string;
  readonly subagentName: string;
  readonly subagentTask: string;
  readonly subagentStatus: string;
}

/** Tailwind theme for the tool-call card. */
export const chatToolTheme = {
  root: 'dcf-chat-tool block min-w-0 rounded-xl border bg-[var(--dcf-harness-color-bg-elevated)] p-3 text-[var(--dcf-harness-fg)] shadow-theme-xs',
  header: 'flex min-w-0 flex-wrap items-center gap-2',
  icon: 'text-[var(--dcf-harness-fg-muted)]',
  heading: 'min-w-0 flex-1',
  name: 'text-sm font-semibold text-[var(--dcf-harness-fg)]',
  toolName: 'ml-2 font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  status: 'inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs',
  trigger:
    'dcf-touch-target inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-2 text-sm text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight]',
  error: 'mt-2 text-sm text-[var(--dcf-harness-color-text-danger)]',
  content: 'mt-3 grid gap-3 border-t border-[var(--dcf-harness-color-border)] pt-3',
  pane: 'min-w-0',
  paneTitle: 'mb-1 mt-0 text-xs font-semibold text-[var(--dcf-harness-fg-muted)]',
  json: 'max-h-64 overflow-auto rounded-lg bg-[var(--dcf-harness-bg)] p-2 font-mono text-xs text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2',
  state: {
    'input-streaming': 'border-[var(--dcf-harness-color-primary)]',
    'input-available': 'border-[var(--dcf-harness-color-border)]',
    'output-available': 'border-[var(--dcf-harness-color-success)]',
    'output-error': 'border-[var(--dcf-harness-color-danger)]',
    'output-denied': 'border-[var(--dcf-harness-color-warning)]',
  },
  tone: {
    'input-streaming': 'text-[var(--dcf-harness-fg)]',
    'input-available': 'text-[var(--dcf-harness-fg-muted)]',
    'output-available': 'text-[var(--dcf-harness-color-text-success)]',
    'output-error': 'text-[var(--dcf-harness-color-text-danger)]',
    'output-denied': 'text-[var(--dcf-harness-color-warning)]',
  },
  statusIcon: {
    'input-streaming': 'loader',
    'input-available': 'loader',
    'output-available': 'check',
    'output-error': 'x',
    'output-denied': 'x',
  },
  row: 'group/activity flex min-w-0 flex-col',
  rowButton:
    'flex h-5 w-full min-w-0 items-center gap-2 rounded-md border-0 bg-transparent py-0.5 pr-1 pl-0 text-left text-sm text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  rowIcon: 'inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  rowLabel: 'shrink-0 whitespace-nowrap text-sm leading-[calc(var(--dcf-font-size)*16/14)]',
  rowTarget: 'min-w-0 truncate whitespace-nowrap text-sm leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)]',
  rowRunning: 'shrink-0 whitespace-nowrap text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)]',
  rowFailed: 'shrink-0 whitespace-nowrap text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-color-text-danger)]',
  rowChevron:
    'inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)] transition-[opacity,transform] duration-150 motion-reduce:transition-none',
  rowChevronOpen: '[transform:rotate(90deg)]',
  rowBody: 'min-w-0 pl-0 pt-1',
  bodyCard:
    'my-1 min-w-0 overflow-hidden rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)]',
  bodyHeader:
    'border-b border-[var(--dcf-harness-color-border)] px-3 py-1.5 font-mono text-xs text-[var(--dcf-harness-fg)]',
  bodyCode:
    'm-0 max-h-80 overflow-auto px-3 py-2 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] whitespace-pre-wrap text-[var(--dcf-harness-fg)]',
  bodyLabel: 'mt-1 mb-1 text-xs font-medium text-[var(--dcf-harness-fg-muted)]',
  bodyJson:
    'm-0 max-h-80 overflow-auto rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 py-2 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-[var(--dcf-harness-fg)]',
  diffHeader:
    'flex items-center justify-between gap-2 border-b border-[var(--dcf-harness-color-border)] px-3 py-1.5',
  diffPath: 'min-w-0 truncate font-mono text-xs text-[var(--dcf-harness-fg)]',
  diffCounts: 'shrink-0 whitespace-nowrap font-mono text-xs',
  diffCountAdd: 'text-[var(--dcf-harness-color-text-success)]',
  diffCountRemove: 'text-[var(--dcf-harness-color-text-danger)]',
  diffLine: 'px-3 py-0.5 font-mono text-xs leading-[calc(var(--dcf-font-size)*20/14)] whitespace-pre-wrap',
  diffAdd: 'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-success)]',
  diffRemove: 'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-danger)]',
  subagentRow: 'group/activity flex min-w-0 flex-col',
  subagentIcon: 'inline-flex size-5 shrink-0 items-center justify-center',
  subagentName: 'shrink-0 whitespace-nowrap text-sm leading-[calc(var(--dcf-font-size)*16/14)]',
  subagentTask: 'min-w-0 truncate whitespace-nowrap text-sm leading-[calc(var(--dcf-font-size)*16/14)] text-[var(--dcf-harness-fg-muted)]',
  subagentStatus: 'ml-auto shrink-0 whitespace-nowrap text-xs text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IChatToolTheme;
