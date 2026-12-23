/** Utility classes used by the conversation visibility selector. */
export interface IChatVisibilitySelectorTheme {
  readonly root: string;
  readonly trigger: string;
  readonly label: string;
  readonly value: string;
  readonly panel: string;
  readonly option: string;
  readonly optionSelected: string;
  readonly name: string;
  readonly hint: string;
}

export const chatVisibilitySelectorTheme = {
  root: 'dcf-chat-visibility-selector relative inline-flex flex-col',
  trigger:
    'inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--dcf-harness-bg-2)] px-3 text-sm font-semibold text-[var(--dcf-harness-fg)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-50 forced-colors:forced-color-adjust-auto',
  label: 'sr-only',
  value: 'truncate',
  panel:
    'absolute bottom-full right-0 z-40 mb-1 flex w-64 flex-col gap-1 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-1 shadow-lg',
  option:
    'flex min-h-6 min-w-6 w-full flex-col items-start rounded-md bg-transparent px-2 py-1 text-left text-[var(--dcf-harness-fg)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] forced-colors:forced-color-adjust-auto',
  optionSelected:
    'flex min-h-6 min-w-6 w-full flex-col items-start rounded-md bg-[var(--dcf-harness-interactive-active)] px-2 py-1 text-left text-[var(--dcf-harness-fg)] outline-none hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] forced-colors:forced-color-adjust-auto',
  name: 'text-xs font-semibold',
  hint: 'text-left text-[length:calc(var(--dcf-font-size)*11/14)] leading-snug text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IChatVisibilitySelectorTheme;
