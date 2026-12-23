/** Utility classes used by the context-window meter ring. */
export interface IChatContextMeterTheme {
  readonly root: string;
  readonly box: string;
  readonly ring: string;
  readonly normal: string;
  readonly warn: string;
  readonly critical: string;
  readonly track: string;
  readonly arc: string;
  readonly tooltip: string;
  readonly tooltipTitle: string;
  readonly tooltipValue: string;
}

export const chatContextMeterTheme = {
  root: 'dcf-chat-context-meter group relative inline-flex shrink-0',
  box: 'inline-flex size-7 shrink-0 items-center justify-center rounded-full outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  ring: 'size-5 -rotate-90',
  normal: 'text-[var(--dcf-harness-color-brand-primary)]',
  warn: 'text-[var(--dcf-harness-color-status-in-review)]',
  critical: 'text-[var(--dcf-harness-color-status-exited)]',
  track: 'transition-colors',
  arc: 'transition-[stroke-dasharray] duration-300 motion-reduce:transition-none',
  /** Dark in both palettes, like the app `.dcf-tooltip`: no harness token is, so it keeps the Tailwind colours. */
  tooltip:
    'pointer-events-none absolute bottom-full left-0 z-50 mb-2 hidden w-max max-w-64 rounded-md border border-gray-400 bg-gray-950 px-3 py-1.5 text-xs text-white [box-shadow:var(--dcf-harness-shadow-popover)] group-hover:block group-focus-within:block',
  tooltipTitle: 'm-0 font-medium',
  tooltipValue: 'm-0 tabular-nums',
} as const satisfies IChatContextMeterTheme;
