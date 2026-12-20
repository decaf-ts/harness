import type { AgentChatToolCallState } from '../../types';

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
  root: 'dcf-chat-tool block min-w-0 rounded-xl border bg-white p-3 text-gray-700 shadow-theme-xs dark:bg-gray-900 dark:text-gray-300',
  header: 'flex min-w-0 flex-wrap items-center gap-2',
  icon: 'text-gray-500 dark:text-gray-400',
  heading: 'min-w-0 flex-1',
  name: 'text-sm font-semibold text-gray-900 dark:text-white',
  toolName: 'ml-2 font-mono text-xs text-gray-500 dark:text-gray-400',
  status: 'inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs',
  trigger:
    'dcf-touch-target inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-700 focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[Highlight] dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:focus-visible:outline-primary-300',
  error: 'mt-2 text-sm text-danger-shade dark:text-danger-tint',
  content: 'mt-3 grid gap-3 border-t border-gray-200 pt-3 dark:border-gray-700',
  pane: 'min-w-0',
  paneTitle: 'mb-1 mt-0 text-xs font-semibold text-gray-600 dark:text-gray-300',
  json: 'max-h-64 overflow-auto rounded-lg bg-gray-50 p-2 font-mono text-xs text-gray-700 focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2 dark:bg-gray-800 dark:text-gray-200 dark:focus-visible:outline-primary-300',
  state: {
    'input-streaming': 'border-primary-300 dark:border-primary-700',
    'input-available': 'border-gray-200 dark:border-gray-700',
    'output-available': 'border-success-500 dark:border-success-500',
    'output-error': 'border-error-500 dark:border-error-500',
    'output-denied': 'border-warning-500 dark:border-warning-500',
  },
  tone: {
    'input-streaming': 'text-primary-700 dark:text-primary-300',
    'input-available': 'text-gray-600 dark:text-gray-300',
    'output-available': 'text-success-700 dark:text-success-tint',
    'output-error': 'text-danger-shade dark:text-danger-tint',
    'output-denied': 'text-warning-800 dark:text-warning-tint',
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
    'flex h-5 w-full min-w-0 items-center gap-2 rounded-md border-0 bg-transparent py-0.5 pr-1 pl-0 text-left text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 dark:text-gray-100 dark:focus-visible:outline-primary-300',
  rowIcon: 'inline-flex size-4 shrink-0 items-center justify-center text-gray-500 dark:text-gray-400',
  rowLabel: 'shrink-0 whitespace-nowrap text-sm leading-4',
  rowTarget: 'min-w-0 truncate whitespace-nowrap text-sm leading-4 text-gray-500 dark:text-gray-400',
  rowRunning: 'shrink-0 whitespace-nowrap text-xs leading-4 text-gray-500 dark:text-gray-400',
  rowFailed: 'shrink-0 whitespace-nowrap text-xs leading-4 text-error-700 dark:text-error-300',
  rowChevron:
    'inline-flex size-4 shrink-0 items-center justify-center text-gray-500 transition-[opacity,transform] duration-150 motion-reduce:transition-none dark:text-gray-400',
  rowChevronOpen: '[transform:rotate(90deg)]',
  rowBody: 'min-w-0 pl-0 pt-1',
  bodyCard:
    'my-1 min-w-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800',
  bodyHeader:
    'border-b border-gray-200 px-3 py-1.5 font-mono text-xs text-gray-700 dark:border-gray-700 dark:text-gray-200',
  bodyCode:
    'm-0 max-h-80 overflow-auto px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap text-gray-700 dark:text-gray-200',
  bodyLabel: 'mt-1 mb-1 text-xs font-medium text-gray-500 dark:text-gray-400',
  bodyJson:
    'm-0 max-h-80 overflow-auto rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 font-mono text-xs leading-5 text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200',
  diffHeader:
    'flex items-center justify-between gap-2 border-b border-gray-200 px-3 py-1.5 dark:border-gray-700',
  diffPath: 'min-w-0 truncate font-mono text-xs text-gray-700 dark:text-gray-200',
  diffCounts: 'shrink-0 whitespace-nowrap font-mono text-xs',
  diffCountAdd: 'text-success-700 dark:text-success-400',
  diffCountRemove: 'text-error-700 dark:text-error-300',
  diffLine: 'px-3 py-0.5 font-mono text-xs leading-5 whitespace-pre-wrap',
  diffAdd: 'bg-success-50 text-success-900 dark:bg-success-500/15 dark:text-success-200',
  diffRemove: 'bg-error-50 text-error-900 dark:bg-error-500/15 dark:text-error-200',
  subagentRow: 'group/activity flex min-w-0 flex-col',
  subagentIcon: 'inline-flex size-5 shrink-0 items-center justify-center',
  subagentName: 'shrink-0 whitespace-nowrap text-sm leading-4',
  subagentTask: 'min-w-0 truncate whitespace-nowrap text-sm leading-4 text-gray-500 dark:text-gray-400',
  subagentStatus: 'ml-auto shrink-0 whitespace-nowrap text-xs text-gray-500 dark:text-gray-400',
} as const satisfies IChatToolTheme;
