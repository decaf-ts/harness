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
  root: 'dcf-chat-agent-step block min-w-0 rounded-xl p-3 text-[var(--dcf-harness-fg)]',
  header: 'flex items-center gap-2',
  icon: 'flex h-6 w-6 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  busyIcon: '',
  heading: 'flex min-w-0 flex-1 flex-col',
  name: 'text-sm font-semibold text-[var(--dcf-harness-fg)]',
  id: 'font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  chip: 'rounded-full border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-2 py-0.5 text-xs text-[var(--dcf-harness-fg-muted)]',
  error:
    'mt-2 rounded-lg border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-color-danger)] p-2 text-sm text-[var(--dcf-harness-color-text-danger)]',
  panes: 'mt-2 flex flex-col gap-2',
  pane: 'min-w-0 rounded-lg border border-[var(--dcf-harness-color-border)]',
  summary:
    'min-h-6 cursor-pointer px-2 py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:outline-offset-2',
  json: 'max-h-64 overflow-auto border-t border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-2 text-xs',
  status: {
    running:
      'border border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)]',
    success: 'border border-[var(--dcf-harness-color-success)] bg-[var(--dcf-harness-color-success)]',
    failed: 'border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-color-danger)]',
    suspended: 'border border-[var(--dcf-harness-color-warning)] bg-[var(--dcf-harness-color-warning)]',
    waiting:
      'border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)]',
  },
} as const satisfies IChatAgentStepTheme;
