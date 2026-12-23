/** Utility classes used by chat attachment intake. */
export interface IChatAttachmentInputTheme {
  readonly root: string;
  readonly trigger: string;
  readonly file: string;
  readonly hint: string;
  readonly error: string;
  readonly overlay: string;
  readonly overlayCard: string;
  readonly overlayTitle: string;
  readonly overlayHint: string;
  /** Optional custom trigger glyph class (for example a CSS mask); empty keeps the sprite icon. */
  readonly glyph: string;
}

export const chatAttachmentInputTheme = {
  root: 'dcf-chat-attachment-input relative inline-flex items-center gap-2',
  trigger:
    'dcf-touch-target-hit inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)] outline-hidden hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed disabled:opacity-40 forced-colors:forced-color-adjust-auto',
  file: 'sr-only absolute h-px w-px min-h-6 min-w-6 opacity-0 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  hint: 'sr-only',
  error: 'm-0 inline-flex items-center gap-1 text-xs text-[var(--dcf-harness-color-text-danger)]',
  overlay:
    'fixed inset-0 z-[950] flex items-center justify-center bg-[var(--dcf-harness-alias-surface-scrim)] p-6 backdrop-blur-sm motion-reduce:backdrop-blur-none',
  overlayCard:
    'flex w-full max-w-md flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--dcf-harness-color-primary)] bg-[var(--dcf-harness-color-bg-elevated)] p-8 text-center text-[var(--dcf-harness-fg)] shadow-xl',
  overlayTitle: 'm-0 text-base font-bold',
  overlayHint: 'm-0 text-sm text-[var(--dcf-harness-fg-muted)]',
  glyph: '',
} as const satisfies IChatAttachmentInputTheme;
