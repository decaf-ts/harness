/** Utility classes used by the slash-command popover. */
export interface IChatSlashCommandsTheme {
  readonly root: string;
  readonly list: string;
  readonly emptyList: string;
  readonly option: string;
  readonly optionActive: string;
  readonly name: string;
  readonly description: string;
  readonly plugin: string;
  readonly empty: string;
  readonly emptyState: string;
}

export const chatSlashCommandsTheme = {
  root: 'dcf-chat-slash-commands block',
  list: 'flex max-h-60 flex-col gap-1 overflow-y-auto rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1 shadow-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  emptyList:
    'flex max-h-60 flex-col overflow-y-auto rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1 shadow-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  option:
    'flex min-h-6 min-w-6 w-full flex-col items-start gap-1 rounded-md bg-transparent px-2 py-1 text-left text-[var(--dcf-harness-fg)] outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] forced-colors:forced-color-adjust-auto',
  optionActive:
    'flex min-h-6 min-w-6 w-full flex-col items-start gap-1 rounded-md bg-[var(--dcf-harness-interactive-active)] px-2 py-1 text-left text-[var(--dcf-harness-fg)] outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] forced-colors:forced-color-adjust-auto',
  name: 'text-xs font-semibold',
  description:
    'text-left text-[11px] leading-snug text-[var(--dcf-harness-fg-muted)]',
  plugin:
    'mt-0.5 self-start rounded-full bg-[var(--dcf-harness-bg-2)] px-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--dcf-harness-fg-muted)]',
  empty: 'p-2 text-center text-xs text-[var(--dcf-harness-fg-muted)]',
  emptyState: 'border-0 bg-transparent p-0 shadow-none',
} as const satisfies IChatSlashCommandsTheme;
