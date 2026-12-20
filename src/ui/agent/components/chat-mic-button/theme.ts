/** Utility classes used by the composer microphone button. */
export interface IChatMicButtonTheme {
  readonly root: string;
  readonly button: string;
  readonly disabled: string;
  readonly enabled: string;
  readonly glyph: string;
  readonly tooltip: string;
}

export const chatMicButtonTheme = {
  root: 'dcf-chat-mic-button group relative inline-flex shrink-0',
  button:
    'inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-transparent text-[var(--dcf-harness-fg-muted)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-logo)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-color-brand-logo)]/20',
  disabled: 'cursor-not-allowed opacity-50',
  enabled: 'cursor-pointer',
  glyph:
    'inline-block size-3.5 bg-current [mask-image:url(/assets/harness/icons/microphone.svg)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]',
  tooltip:
    'pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden w-max max-w-64 -translate-x-1/2 rounded-md border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] px-3 py-1.5 text-xs text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)] group-hover:block group-focus-within:block',
} as const satisfies IChatMicButtonTheme;
