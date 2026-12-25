/**
 * @module harness-chat/ui/components/command-claim-chip/theme
 * @description Tailwind class map of the command claim chip.
 */
/** Utility classes used by the command claim chip. */
export interface IHarnessCommandClaimChipTheme {
  readonly root: string;
  readonly token: string;
  readonly title: string;
  readonly hint: string;
  readonly remove: string;
}

export const harnessCommandClaimChipTheme = {
  root: 'inline-flex min-h-7 min-w-0 max-w-full items-center gap-1.5 rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-2.5 py-0.5 text-xs text-[var(--dcf-harness-fg)]',
  token: 'shrink-0 whitespace-nowrap font-mono text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold text-[var(--dcf-harness-fg)]',
  title: 'min-w-0 truncate text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  hint: 'min-w-0 truncate text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  remove:
    'inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] forced-colors:forced-color-adjust-auto',
} as const satisfies IHarnessCommandClaimChipTheme;
