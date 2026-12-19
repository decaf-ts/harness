import type { AgentChatAgentStepStatus } from '../../types';

/** Tailwind class slots rendered by the agent-step component. */
export interface IChatAgentStepTheme {
  readonly root: string;
  readonly header: string;
  readonly icon: string;
  readonly busyIcon: string;
  readonly heading: string;
  readonly name: string;
  readonly id: string;
  readonly chip: string;
  readonly error: string;
  readonly panes: string;
  readonly pane: string;
  readonly summary: string;
  readonly json: string;
  readonly status: Readonly<Record<AgentChatAgentStepStatus, string>>;
}

/** Tailwind theme slots for one agent workflow step. */
export const chatAgentStepTheme = {
  root: 'dcf-chat-agent-step block min-w-0 rounded-xl p-3 text-gray-700 dark:text-gray-300',
  header: 'flex items-center gap-2',
  icon: 'flex h-6 w-6 shrink-0 items-center justify-center text-gray-600 dark:text-gray-400',
  busyIcon: '',
  heading: 'flex min-w-0 flex-1 flex-col',
  name: 'text-sm font-semibold text-gray-900 dark:text-white',
  id: 'font-mono text-xs text-gray-600 dark:text-gray-400',
  chip: 'rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300',
  error:
    'mt-2 rounded-lg border border-danger/20 bg-danger-tint p-2 text-sm text-danger-shade dark:border-danger/40 dark:bg-danger/10 dark:text-danger-tint',
  panes: 'mt-2 flex flex-col gap-2',
  pane: 'min-w-0 rounded-lg border border-gray-200 dark:border-gray-700',
  summary:
    'min-h-6 cursor-pointer px-2 py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 dark:focus-visible:outline-primary-tint',
  json: 'max-h-64 overflow-auto border-t border-gray-200 bg-gray-50 p-2 text-xs dark:border-gray-700 dark:bg-gray-800',
  status: {
    running:
      'border border-primary-500 bg-primary-50 dark:border-primary-700 dark:bg-primary-500/[0.12]',
    success: 'border border-success-500 bg-success-tint dark:border-success-400 dark:bg-success-500/10',
    failed: 'border border-danger/20 bg-danger-tint dark:border-danger/40 dark:bg-danger/10',
    suspended: 'border border-warning-500 bg-warning-tint dark:border-warning-400 dark:bg-warning/10',
    waiting:
      'border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900',
  },
} as const satisfies IChatAgentStepTheme;
