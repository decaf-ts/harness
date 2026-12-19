import type { AgentChatWorkflowStepStatus } from '../../types';

/** Tailwind slots for the nested agent transcript block. */
export interface IChatNestedAgentTheme {
  readonly root: string;
  readonly header: string;
  readonly icon: string;
  readonly heading: string;
  readonly name: string;
  readonly run: string;
  readonly ancestry: string;
  readonly chip: string;
  readonly statusIcon: string;
  readonly text: string;
  readonly caret: string;
  readonly errors: string;
  readonly error: string;
  readonly errorTool: string;
  readonly errorMessage: string;
  readonly status: Readonly<Record<AgentChatWorkflowStepStatus, string>>;
  readonly depth: Readonly<Record<0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, string>>;
}

/** Tailwind theme slots for nested agents. */
export const chatNestedAgentTheme = {
  root: 'dcf-chat-nested-agent block min-w-0 rounded-xl p-3',
  header: 'flex min-w-0 items-center gap-2',
  icon: 'flex h-6 w-6 shrink-0 items-center justify-center text-neutral-600 dark:text-neutral-400',
  heading: 'flex min-w-0 flex-1 flex-col',
  name: 'text-sm font-semibold text-gray-900 dark:text-white',
  run: 'font-mono text-xs text-neutral-600 dark:text-neutral-400',
  ancestry: 'max-w-40 truncate text-xs text-neutral-600 dark:text-neutral-400',
  chip: 'rounded-full px-2 py-0.5 text-xs',
  statusIcon:
    'flex h-6 w-6 items-center justify-center text-neutral-600 dark:text-neutral-400',
  text: 'my-2 whitespace-pre-wrap break-words text-sm',
  caret:
    'ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-primary-600 motion-reduce:animate-none dark:bg-gray-200',
  errors: 'flex flex-col gap-1',
  error:
    'flex items-start gap-2 rounded-lg border border-error-500 bg-error-50 p-2 text-sm text-error-900 dark:border-error-400 dark:bg-error-950 dark:text-error-100',
  errorTool: 'shrink-0 font-mono font-semibold',
  errorMessage: 'break-words',
  status: {
    running:
      'border border-primary-500 bg-primary-50 text-gray-700 dark:border-primary-300 dark:bg-primary-500/20 dark:text-gray-300',
    success:
      'border border-success-600 bg-success-50 text-success-700 dark:border-success-400 dark:bg-gray-900 dark:text-success-400',
    failed:
      'border border-error-500 bg-error-50 text-error-900 dark:border-error-400 dark:bg-error-950 dark:text-error-100',
    suspended:
      'border border-warning-600 bg-warning-50 text-warning-900 dark:border-warning-400 dark:bg-warning-950 dark:text-warning-100',
    waiting:
      'border border-gray-200 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300',
  },
  depth: {
    0: 'pl-0',
    1: 'pl-4',
    2: 'pl-8',
    3: 'pl-12',
    4: 'pl-16',
    5: 'pl-20',
    6: 'pl-24',
    7: 'pl-28',
    8: 'pl-32',
  },
} as const satisfies IChatNestedAgentTheme;
