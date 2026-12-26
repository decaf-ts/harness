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
}

export const chatContextMeterTheme = {
  root: 'dcf-chat-context-meter relative inline-flex shrink-0',
  box: 'inline-flex size-7 shrink-0 items-center justify-center rounded-full outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  ring: 'size-5 -rotate-90',
  normal: 'text-[var(--dcf-harness-color-brand-primary)]',
  warn: 'text-[var(--dcf-harness-color-status-in-review)]',
  critical: 'text-[var(--dcf-harness-color-status-exited)]',
  track: 'transition-colors',
  arc: 'transition-[stroke-dasharray] duration-300 motion-reduce:transition-none',
} as const satisfies IChatContextMeterTheme;
