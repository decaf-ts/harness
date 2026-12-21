/** Utility classes used by the composer microphone button. */
export interface IChatMicButtonTheme {
  readonly root: string;
  readonly button: string;
  readonly disabled: string;
  readonly enabled: string;
  readonly tooltip: string;
}

export const chatMicButtonTheme = {
  root: 'dcf-chat-mic-button group relative inline-flex shrink-0',
  button: 'size-7! p-0!',
  disabled: 'cursor-not-allowed! opacity-50',
  enabled: '',
  tooltip:
    'pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 hidden w-max max-w-64 -translate-x-1/2 rounded-md border border-[var(--dcf-harness-color-border-overlay)] bg-[var(--dcf-harness-color-bg-elevated)] px-3 py-1.5 text-xs text-[var(--dcf-harness-fg)] [box-shadow:var(--dcf-harness-shadow-popover)] group-hover:block group-focus-within:block',
} as const satisfies IChatMicButtonTheme;
