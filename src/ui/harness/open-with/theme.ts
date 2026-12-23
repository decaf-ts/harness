/**
 * @module harness-ui/open-with/theme
 * @description Tailwind class map of the open-with split button.
 */
export interface IOpenWithButtonTheme {
  readonly root: string;
  readonly split: string;
  readonly main: string;
  readonly mainLabel: string;
  readonly arrow: string;
  readonly arrowTooltip: string;
  readonly panel: string;
  readonly item: string;
  readonly itemIcon: string;
  readonly itemFallback: string;
  readonly itemLabel: string;
  readonly divider: string;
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
  panel:
    'absolute top-full right-0 z-40 mt-1 flex max-h-80 w-64 max-w-[calc(100vw-1rem)] flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-[10px] border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] p-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] [box-shadow:var(--dcf-harness-shadow-popover)]',
  item: 'flex w-full cursor-pointer items-center gap-2 rounded-md bg-transparent px-2 py-1.5 text-left text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50',
  itemIcon: 'inline-flex size-4 shrink-0 items-center justify-center overflow-hidden',
  itemFallback: 'inline-flex size-4 shrink-0 items-center justify-center text-[var(--dcf-harness-fg-muted)]',
  itemLabel: 'min-w-0 flex-1 truncate whitespace-nowrap',
  divider: 'my-1 h-px bg-[var(--dcf-harness-color-border)]',
  // Announced to screen readers only.
  status: 'sr-only',
  alert: 'mt-1 max-w-72 rounded-md border border-[var(--dcf-harness-color-text-danger)] px-2 py-1 text-xs text-[var(--dcf-harness-color-text-danger)]',
} as const satisfies IOpenWithButtonTheme;
