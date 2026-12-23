import type { AgentChatWorkflowStepStatus } from '@decaf-ts/harness-chat/shared';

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
  root: 'dcf-chat-workflow-status block min-w-0 overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] text-[var(--dcf-harness-fg)] shadow-theme-xs',
  header:
    'flex items-center gap-2 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 py-2',
  title: 'm-0 flex-1 text-sm font-semibold text-[var(--dcf-harness-fg)]',
  count:
    'rounded-full border border-[var(--dcf-harness-color-border)] px-2 py-0.5 text-xs text-[var(--dcf-harness-fg-muted)]',
  list: 'm-0 list-none p-0',
  step: 'border-t p-3 first:border-t-0 border-[var(--dcf-harness-color-border)]',
  row: 'flex min-w-0 items-center gap-2',
  name: 'min-w-0 flex-1 break-words text-sm font-medium text-[var(--dcf-harness-fg)]',
  chip: 'rounded-full px-2 py-0.5 text-xs text-[var(--dcf-harness-fg)]',
  error:
    'mt-2 rounded-lg border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)] p-2 text-sm text-[var(--dcf-harness-color-text-danger)]',
  output: 'mt-2 rounded-lg border border-[var(--dcf-harness-color-border)]',
  summary:
    'min-h-6 cursor-pointer px-2 py-1 text-sm focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2',
  json: 'max-h-64 overflow-auto border-t border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-2 text-xs',
  empty: 'p-3',
  status: {
    running:
      'border-l-2 border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)]',
    success:
      'border-l-2 border-[var(--dcf-harness-color-success)] bg-[var(--dcf-harness-bg-2)]',
    failed:
      'border-l-2 border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)]',
    suspended:
      'border-l-2 border-[var(--dcf-harness-color-warning)] bg-[var(--dcf-harness-bg-2)]',
    waiting:
      'border-l-2 border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)]',
  },
} as const satisfies IChatWorkflowStatusTheme;
