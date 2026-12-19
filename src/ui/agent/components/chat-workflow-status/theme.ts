import type { AgentChatWorkflowStepStatus } from '../../types';

/** Tailwind slots used by the workflow status component. */
export interface IChatWorkflowStatusTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly count: string;
  readonly list: string;
  readonly step: string;
  readonly row: string;
  readonly name: string;
  readonly chip: string;
  readonly error: string;
  readonly output: string;
  readonly summary: string;
  readonly json: string;
  readonly empty: string;
  readonly status: Readonly<Record<AgentChatWorkflowStepStatus, string>>;
}

/** Tailwind theme slots for workflow run status. */
export const chatWorkflowStatusTheme = {
  root: 'dcf-chat-workflow-status block min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-700 shadow-theme-xs dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300',
  header:
    'flex items-center gap-2 border-b border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-gray-800',
  title: 'm-0 flex-1 text-sm font-semibold text-gray-900 dark:text-white',
  count:
    'rounded-full border border-gray-200 px-2 py-0.5 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400',
  list: 'm-0 list-none p-0',
  step: 'border-t p-3 first:border-t-0 dark:border-gray-700',
  row: 'flex min-w-0 items-center gap-2',
  name: 'min-w-0 flex-1 break-words text-sm font-medium text-gray-900 dark:text-white',
  chip: 'rounded-full px-2 py-0.5 text-xs text-gray-700 dark:text-gray-300',
  error:
    'mt-2 rounded-lg border border-danger bg-danger-tint/20 p-2 text-sm text-danger-shade dark:text-danger-tint',
  output: 'mt-2 rounded-lg border border-gray-200 dark:border-gray-700',
  summary:
    'min-h-6 cursor-pointer px-2 py-1 text-sm focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2 dark:focus-visible:outline-primary-300',
  json: 'max-h-64 overflow-auto border-t border-gray-200 bg-gray-50 p-2 text-xs dark:border-gray-700 dark:bg-gray-800',
  empty: 'p-3',
  status: {
    running:
      'border-l-2 border-primary-500 bg-primary-50 dark:border-primary-500 dark:bg-primary-500/20',
    success:
      'border-l-2 border-success-500 bg-success-50 dark:border-success-500 dark:bg-success-500/10',
    failed:
      'border-l-2 border-danger/20 bg-error-50 dark:border-danger/40 dark:bg-danger/10',
    suspended:
      'border-l-2 border-warning-500 bg-warning-50 dark:border-warning-500 dark:bg-warning-500/10',
    waiting:
      'border-l-2 border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-900',
  },
} as const satisfies IChatWorkflowStatusTheme;
