import type { AgentChatTrackerStatus } from '../../types';

export interface ITrackerStepView {
  readonly id: 'box' | 'gps' | 'home';
  readonly icon: string;
  readonly threshold: number;
}
export const TRACKER_STEPS: readonly ITrackerStepView[] = [
  { id: 'box', icon: 'box', threshold: 34 },
  { id: 'gps', icon: 'gps', threshold: 71 },
  { id: 'home', icon: 'home', threshold: 100 },
];
export const TRACKER_PROGRESS: Readonly<Record<AgentChatTrackerStatus, number>> = {
  ordered: 34,
  shipped: 71,
  delivered: 100,
  cancelled: 0,
};

/** Tailwind class slots for the shipment tracker. */
export interface IChatToolTrackerTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly status: string;
  readonly timeline: string;
  readonly step: string;
  readonly node: string;
  readonly stepLabel: string;
  readonly connector: string;
  readonly connectorFill: string;
  readonly progress: string;
  readonly progressFill: string;
  readonly footer: string;
  readonly progressLabel: string;
  readonly description: string;
  readonly stepState: Readonly<Record<'complete' | 'active' | 'pending' | 'cancelled', string>>;
}

/** Tailwind theme for the shipment tracker. */
export const chatToolTrackerTheme = {
  root: 'dcf-chat-tool-tracker block min-w-0 rounded-xl border border-gray-200 bg-white p-3 text-gray-700 shadow-theme-xs dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300',
  header: 'flex flex-wrap items-center gap-2',
  title: 'm-0 flex-1 text-sm font-semibold text-gray-900 dark:text-white',
  status:
    'rounded-full bg-primary-50 px-2 py-1 text-xs text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-300',
  timeline: 'my-4 flex items-center',
  step: 'flex min-w-0 flex-col items-center gap-1 text-center',
  node: 'flex h-9 w-9 items-center justify-center rounded-full',
  stepLabel: 'text-xs text-gray-500 dark:text-gray-400',
  connector:
    'h-1 min-w-2 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700',
  connectorFill: 'block h-full bg-primary-600 dark:bg-primary-400',
  progress:
    'block h-2 overflow-hidden rounded-full bg-gray-200 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 dark:bg-gray-700 dark:focus-visible:outline-primary-300',
  progressFill: 'block h-full bg-primary-600 dark:bg-primary-400',
  footer: 'mt-3',
  progressLabel: 'text-sm font-semibold text-gray-800 dark:text-gray-100',
  description: 'mt-1 text-sm text-gray-500 dark:text-gray-400',
  stepState: {
    complete:
      'border border-success-500 bg-success-50 text-success-700 dark:bg-success-500/[0.12] dark:text-success-tint',
    active:
      'border border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-500/[0.12] dark:text-primary-300',
    pending:
      'border border-gray-300 bg-white text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-400',
    cancelled:
      'border border-error-500 bg-error-50 text-danger-shade dark:bg-error-500/[0.12] dark:text-danger-tint',
  },
} as const satisfies IChatToolTrackerTheme;
