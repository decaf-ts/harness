export interface IChatThinkingMessageTheme {
  readonly root: string;
  readonly avatar: string;
  readonly body: string;
  readonly label: string;
  readonly lines: string;
  readonly line: string;
  readonly inline: string;
  readonly inlineIcon: string;
  readonly inlineLabel: string;
}

export const chatThinkingMessageTheme = {
  root: 'dcf-chat-thinking-message flex min-w-0 items-center gap-3 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] p-3 text-left text-sm text-[var(--dcf-harness-fg)]',
  avatar:
    'flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg-muted)]',
  body: 'min-w-0 flex-1',
  label: 'mb-2 block font-medium',
  lines: 'flex flex-col gap-2',
  line: 'block h-2 rounded-full bg-[var(--dcf-harness-bg-2)]',
  inline: 'flex min-w-0 items-center gap-2 text-sm text-[var(--dcf-harness-fg-muted)]',
  inlineIcon: 'inline-flex size-4 shrink-0 items-center justify-center',
  inlineLabel: 'whitespace-nowrap',
} as const satisfies IChatThinkingMessageTheme;
