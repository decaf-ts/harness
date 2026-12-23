import type { AgentChatApprovalStatus } from '@decaf-ts/harness-chat/shared';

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
  readonly emptyState: string;
  readonly actions: string;
  readonly approve: string;
  readonly reject: string;
  readonly status: Readonly<Record<AgentChatApprovalStatus, string>>;
  readonly statusChip: Readonly<Record<AgentChatApprovalStatus, string>>;
}

/** Theme slots for caller-approval UI. */
export const chatApprovalTheme = {
  root: 'dcf-chat-approval block min-w-0 rounded-xl p-3 text-[var(--dcf-harness-fg)] shadow-theme-xs',
  header: 'flex min-w-0 items-center gap-2',
  heading: 'min-w-0 flex-1',
  title: 'm-0 text-sm font-bold text-[var(--dcf-harness-fg)]',
  tool: 'font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  chip: 'rounded-full px-2 py-0.5 text-xs',
  run: 'mt-2 flex gap-2 text-xs text-[var(--dcf-harness-fg-muted)]',
  runLabel: 'font-semibold',
  runId: 'font-mono',
  payload: 'mt-3 min-w-0',
  payloadTitle: 'mb-1 mt-0 text-sm font-semibold text-[var(--dcf-harness-fg)]',
  json: 'max-h-64 min-h-6 overflow-auto rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-2 text-xs focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2',
  emptyPayload: 'min-w-0',
  emptyState: 'border-0! bg-transparent! shadow-none!',
  actions: 'mt-3 flex flex-wrap gap-2',
  approve:
    'dcf-touch-target inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--dcf-harness-color-primary)] px-3 py-2 text-sm font-semibold text-[var(--dcf-harness-color-primary-contrast)] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  reject:
    'dcf-touch-target inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 py-2 text-sm font-semibold text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 forced-colors:focus-visible:outline-[Highlight] motion-reduce:transition-none',
  status: {
    pending: 'border border-[var(--dcf-harness-color-warning)] bg-[var(--dcf-harness-bg)]',
    approved: 'border border-[var(--dcf-harness-color-success)] bg-[var(--dcf-harness-bg)]',
    rejected: 'border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg)]',
  },
  statusChip: {
    pending: 'bg-[var(--dcf-harness-bg-1)] text-[var(--dcf-harness-color-warning)]',
    approved: 'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-success)]',
    rejected: 'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-danger)]',
  },
} as const satisfies IChatApprovalTheme;
