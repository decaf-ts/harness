import type { AgentChatToolCallState } from '../../../shared/types';
import { chatBlock, chatCard, chatCardHost, chatLine } from '../../theme/line';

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
  readonly cardContent: string;
  readonly bodyHeader: string;
  readonly bodyTitle: string;
  readonly bodyCode: string;
  readonly bodyLabel: string;
  readonly bodyJson: string;
  readonly bodyError: string;
  readonly bodyActions: string;
  readonly diffHeader: string;
  readonly diffPath: string;
  readonly diffBody: string;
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

/** Heading of the opened row card; only the shell command adds `pre-wrap`, so a title never draws template whitespace. */
const bodyHeading = 'min-w-0 px-4 pt-3 pb-2 font-mono text-sm wrap-anywhere text-[var(--dcf-harness-fg)]';

/** Tailwind theme for the tool-call card. */
export const chatToolTheme = {
  root: 'dcf-chat-tool block min-w-0 rounded-xl border bg-[var(--dcf-harness-color-bg-elevated)] p-3 text-[var(--dcf-harness-fg)] shadow-theme-xs',
  header: 'flex min-w-0 flex-wrap items-center gap-2',
  icon: 'text-[var(--dcf-harness-fg-muted)]',
  heading: 'min-w-0 flex-1',
  name: 'text-sm font-semibold text-[var(--dcf-harness-fg)]',
  toolName: 'ml-2 font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  status: 'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs',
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
  row: 'group/activity flex min-w-0 flex-col gap-2',
  rowButton: chatLine,
  rowIcon: 'inline-flex size-4 shrink-0 items-center justify-center',
  rowLabel: 'shrink-0 whitespace-nowrap',
  rowTarget: 'min-w-0 truncate font-mono',
  rowRunning: 'shrink-0 whitespace-nowrap text-xs',
  rowFailed: 'shrink-0 whitespace-nowrap text-xs text-[var(--dcf-harness-color-text-danger)]',
  rowChevron:
    'inline-flex size-4 shrink-0 items-center justify-center transition-transform duration-150 motion-reduce:transition-none',
  rowChevronOpen: 'rotate-90',
  rowBody: `${chatCardHost} block pb-1`,
  bodyCard: chatCard,
  cardContent: 'flex min-w-0 flex-col',
  bodyHeader: `${bodyHeading} whitespace-pre-wrap`,
  bodyTitle: bodyHeading,
  bodyCode: `${chatBlock} text-[var(--dcf-harness-fg-muted)]`,
  bodyLabel: 'px-4 pt-1 pb-1 text-xs font-medium text-[var(--dcf-harness-fg-muted)]',
  bodyJson: `${chatBlock} text-[var(--dcf-harness-fg-muted)]`,
  bodyError: `${chatBlock} text-[var(--dcf-harness-color-text-danger)]`,
  bodyActions: 'flex justify-end',
  diffHeader: 'flex items-center justify-between gap-2 px-4 pt-3 pb-2',
  diffPath: 'min-w-0 truncate font-mono text-sm text-[var(--dcf-harness-fg)]',
  diffBody: `${chatBlock} px-0!`,
  diffCounts: 'shrink-0 whitespace-nowrap font-mono text-xs',
  diffCountAdd: 'text-[var(--dcf-harness-color-text-success)]',
  diffCountRemove: 'text-[var(--dcf-harness-color-text-danger)]',
  diffLine: 'px-4 whitespace-pre-wrap wrap-anywhere',
  diffAdd: 'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-success)]',
  diffRemove: 'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-danger)]',
  subagentRow: 'group/activity flex min-w-0 flex-col gap-2',
  subagentIcon: 'inline-flex size-4 shrink-0 items-center justify-center',
  subagentName: 'shrink-0 whitespace-nowrap',
  subagentTask: 'min-w-0 truncate font-mono',
  subagentStatus: 'shrink-0 whitespace-nowrap text-xs',
} as const satisfies IChatToolTheme;
