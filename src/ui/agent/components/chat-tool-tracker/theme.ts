import type { AgentChatTrackerStatus } from '@decaf-ts/harness-chat/shared';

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
  root: 'dcf-chat-tool-tracker block min-w-0 rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-3 text-[var(--dcf-harness-fg)] shadow-theme-xs',
  header: 'flex flex-wrap items-center gap-2',
  title: 'm-0 flex-1 text-sm font-semibold text-[var(--dcf-harness-fg)]',
  status:
    'rounded-full bg-[var(--dcf-harness-interactive-active)] px-2 py-1 text-xs text-[var(--dcf-harness-fg)]',
  timeline: 'my-4 flex items-center',
  step: 'flex min-w-0 flex-col items-center gap-1 text-center',
  node: 'flex h-9 w-9 items-center justify-center rounded-full',
  stepLabel: 'text-xs text-[var(--dcf-harness-fg-muted)]',
  connector:
    'h-1 min-w-2 flex-1 overflow-hidden rounded-full bg-[var(--dcf-harness-bg-2)]',
  connectorFill: 'block h-full bg-[var(--dcf-harness-color-primary)]',
  progress:
    'block h-2 overflow-hidden rounded-full bg-[var(--dcf-harness-bg-2)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  progressFill: 'block h-full bg-[var(--dcf-harness-color-primary)]',
  footer: 'mt-3',
  progressLabel: 'text-sm font-semibold text-[var(--dcf-harness-fg)]',
  description: 'mt-1 text-sm text-[var(--dcf-harness-fg-muted)]',
  stepState: {
    complete:
      'border border-[var(--dcf-harness-color-success)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-success)]',
    active:
      'border border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)]',
    pending:
      'border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg-muted)]',
    cancelled:
      'border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-danger)]',
  },
} as const satisfies IChatToolTrackerTheme;
