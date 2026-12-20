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
  root: 'dcf-chat-thinking-message flex min-w-0 items-center gap-3 rounded-lg border border-neutral-200 bg-white p-3 text-left text-sm text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100',
  avatar:
    'flex size-8 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
  body: 'min-w-0 flex-1',
  label: 'mb-2 block font-medium',
  lines: 'flex flex-col gap-2',
  line: 'block h-2 rounded-full bg-neutral-200 dark:bg-neutral-700',
  inline: 'flex min-w-0 items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400',
  inlineIcon: 'inline-flex size-4 shrink-0 items-center justify-center',
  inlineLabel: 'whitespace-nowrap',
} as const satisfies IChatThinkingMessageTheme;
