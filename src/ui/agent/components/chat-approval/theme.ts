import type { AgentChatApprovalStatus } from '../../types';

/** Tailwind class slots for the approval prompt. */
export interface IChatApprovalTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly title: string;
  readonly tool: string;
  readonly chip: string;
  readonly run: string;
  readonly runLabel: string;
  readonly runId: string;
  readonly payload: string;
  readonly payloadTitle: string;
  readonly json: string;
  readonly emptyPayload: string;
  readonly actions: string;
  readonly approve: string;
  readonly reject: string;
  readonly status: Readonly<Record<AgentChatApprovalStatus, string>>;
  readonly statusChip: Readonly<Record<AgentChatApprovalStatus, string>>;
}

/** Theme slots for caller-approval UI. */
export const chatApprovalTheme = {
  root: 'dcf-chat-approval block min-w-0 rounded-xl p-3 text-gray-700 shadow-theme-xs dark:text-gray-300',
  header: 'flex min-w-0 items-center gap-2',
  heading: 'min-w-0 flex-1',
  title: 'm-0 text-sm font-bold text-gray-900 dark:text-white',
  tool: 'font-mono text-xs text-gray-500 dark:text-gray-400',
  chip: 'rounded-full px-2 py-0.5 text-xs',
  run: 'mt-2 flex gap-2 text-xs text-gray-500 dark:text-gray-400',
  runLabel: 'font-semibold',
  runId: 'font-mono',
  payload: 'mt-3 min-w-0',
  payloadTitle: 'mb-1 mt-0 text-sm font-semibold text-gray-900 dark:text-white',
  json: 'max-h-64 min-h-6 overflow-auto rounded-lg border border-gray-200 bg-gray-50 p-2 text-xs focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 dark:border-gray-700 dark:bg-gray-800 dark:focus-visible:outline-primary-tint',
  emptyPayload: 'min-w-0',
  actions: 'mt-3 flex flex-wrap gap-2',
  approve:
    'dcf-touch-target inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-success-700 px-3 py-2 text-sm font-semibold text-white hover:bg-success-700/90 focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 forced-colors:focus-visible:outline-[Highlight] dark:hover:bg-success-700/90 motion-reduce:transition-none',
  reject:
    'dcf-touch-target inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 forced-colors:focus-visible:outline-[Highlight] dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 motion-reduce:transition-none',
  status: {
    pending: 'border border-warning-500 bg-white dark:bg-gray-900',
    approved: 'border border-success-500 bg-white dark:bg-gray-900',
    rejected: 'border border-danger/20 bg-white dark:bg-gray-900',
  },
  statusChip: {
    pending: 'bg-warning-tint/20 text-warning-800 dark:text-warning-tint',
    approved: 'bg-success-tint/20 text-success-700 dark:text-success-tint',
    rejected: 'bg-danger-tint/20 text-danger-shade dark:text-danger-tint',
  },
} as const satisfies IChatApprovalTheme;
