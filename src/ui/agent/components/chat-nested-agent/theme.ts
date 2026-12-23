import type { AgentChatWorkflowStepStatus } from '@decaf-ts/harness-chat/shared';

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
  icon: 'flex h-6 w-6 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  heading: 'flex min-w-0 flex-1 flex-col',
  name: 'text-sm font-semibold text-[var(--dcf-harness-fg)]',
  run: 'font-mono text-xs text-[var(--dcf-harness-fg-muted)]',
  ancestry: 'max-w-40 truncate text-xs text-[var(--dcf-harness-fg-muted)]',
  chip: 'rounded-full px-2 py-0.5 text-xs',
  statusIcon:
    'flex h-6 w-6 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  text: 'my-2 whitespace-pre-wrap break-words text-sm',
  caret:
    'ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-[var(--dcf-harness-color-primary)] motion-reduce:animate-none',
  errors: 'flex flex-col gap-1',
  error:
    'flex items-start gap-2 rounded-lg border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)] p-2 text-sm text-[var(--dcf-harness-color-text-danger)]',
  errorTool: 'shrink-0 font-mono font-semibold',
  errorMessage: 'break-words',
  status: {
    running:
      'border border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)]',
    success:
      'border border-[var(--dcf-harness-color-success)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-success)]',
    failed:
      'border border-[var(--dcf-harness-color-danger)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-text-danger)]',
    suspended:
      'border border-[var(--dcf-harness-color-warning)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-warning)]',
    waiting:
      'border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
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
