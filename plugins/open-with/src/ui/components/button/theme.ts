/**
 * @module harness-open-with/ui/components/button/theme
 * @description Tailwind class map of the open-with split button.
 */
export interface IOpenWithButtonTheme {
  readonly root: string;
  readonly split: string;
  readonly main: string;
  readonly mainLabel: string;
  readonly arrow: string;
  readonly arrowTooltip: string;
  readonly status: string;
  readonly alert: string;
}

export const openWithButtonTheme = {
  root: 'relative inline-flex flex-col items-end',
  split: 'inline-flex items-center',
  main:
    'min-w-0 gap-1.5! px-2.5! text-[length:calc(var(--dcf-font-size)*13/14)]! font-normal! leading-none! normal-case! h-8! rounded-r-none!',
  mainLabel: 'whitespace-nowrap',
  arrow:
    'min-w-8! gap-0! px-1.5! h-8! rounded-l-none! border-l border-[var(--dcf-harness-color-border)]',
  arrowTooltip: 'inline-flex shrink-0 items-center justify-center',
  // Announced to screen readers only.
  status: 'sr-only',
  alert: 'mt-1 max-w-72 rounded-md border border-[var(--dcf-harness-color-text-danger)] px-2 py-1 text-xs text-[var(--dcf-harness-color-text-danger)]',
} as const satisfies IOpenWithButtonTheme;
