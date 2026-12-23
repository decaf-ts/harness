/**
 * @module harness-chat/ui/components/slash-commands/theme
 * @description Tailwind class map of the slash-command menu.
 */
/** Utility classes used by the slash-command menu. */
export interface IChatSlashCommandsTheme {
  readonly root: string;
  readonly list: string;
  readonly emptyList: string;
  readonly sectionTitle: string;
  readonly option: string;
  readonly optionActive: string;
  readonly glyph: string;
  readonly rowText: string;
  readonly titleRow: string;
  readonly name: string;
  readonly alias: string;
  readonly description: string;
  readonly plugin: string;
  readonly empty: string;
  readonly emptyState: string;
}

export const chatSlashCommandsTheme = {
  root: 'dcf-chat-slash-commands block',
  list: 'flex max-h-96 flex-col gap-0.5 overflow-y-auto rounded-[var(--dcf-harness-radius)] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 [box-shadow:var(--dcf-harness-shadow-popover)] outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  emptyList:
    'flex max-h-64 flex-col overflow-y-auto rounded-[var(--dcf-harness-radius)] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 [box-shadow:var(--dcf-harness-shadow-popover)] outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  sectionTitle:
    'px-2 pt-1.5 pb-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold uppercase tracking-[0.04em] text-[var(--dcf-harness-fg-muted)]',
  option:
    'flex min-h-6 min-w-6 w-full flex-row items-start gap-2 rounded-sm bg-transparent px-2 py-1.5 text-left text-[var(--dcf-harness-fg)] outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] forced-colors:forced-color-adjust-auto',
  optionActive:
    'flex min-h-6 min-w-6 w-full flex-row items-start gap-2 rounded-sm bg-[var(--dcf-harness-interactive-active)] px-2 py-1.5 text-left text-[var(--dcf-harness-fg)] outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] forced-colors:forced-color-adjust-auto',
  glyph: 'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  rowText: 'flex min-w-0 flex-1 flex-col gap-0.5',
  titleRow: 'flex min-w-0 flex-wrap items-baseline gap-1.5',
  name: 'text-xs font-semibold',
  alias: 'text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  description:
    'text-left text-[length:calc(var(--dcf-font-size)*11/14)] leading-snug text-[var(--dcf-harness-fg-muted)]',
  plugin:
    'self-start rounded-lg bg-[var(--dcf-harness-bg-2)] px-1.5 text-[length:calc(var(--dcf-font-size)*10/14)] font-semibold uppercase tracking-wide text-[var(--dcf-harness-fg-muted)]',
  empty: 'p-2 text-center text-xs text-[var(--dcf-harness-fg-muted)]',
  emptyState: 'border-0 bg-transparent p-0 shadow-none',
} as const satisfies IChatSlashCommandsTheme;
