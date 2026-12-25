import type { ElementColor } from '@decaf-ts/for-angular';

/** Background choices of the composer card: the surface colours with a valid ink, plus `none`. */
export type ChatComposerBackground = Exclude<ElementColor, 'secondary' | 'warning' | 'info' | 'medium'> | 'none';

/** Utility classes used by the agent prompt composer. */
export interface IChatComposerTheme {
  readonly root: string;
  readonly label: string;
  readonly input: string;
  readonly actions: string;
  readonly start: string;
  readonly end: string;
  readonly hint: string;
  readonly send: string;
  readonly stop: string;
  /** Added to the stop button while the stop is not confirmed. */
  readonly stopping: string;
  /** Surface fill classes per background choice; `none` keeps the card transparent. */
  readonly background: Readonly<Partial<Record<ChatComposerBackground, string>>>;
  /** Optional custom send glyph class (for example a CSS mask); empty keeps the sprite icon. */
  readonly sendGlyph: string;
  /** Optional custom stop glyph class (for example a CSS mask); empty keeps the sprite icon. */
  readonly stopGlyph: string;
}

export const chatComposerTheme = {
  root: 'dcf-chat-composer flex w-full flex-col gap-4 rounded-[var(--dcf-harness-radius-chat-composer)] border border-[var(--dcf-harness-color-border)] p-4 shadow-theme-xs transition-colors focus-within:border-[var(--dcf-harness-alias-border-focus)] focus-within:ring-3 focus-within:ring-[var(--dcf-harness-alias-border-focus)] motion-reduce:transition-none',
  label: 'sr-only',
  input:
    'min-h-20 max-h-36 w-full resize-none border-0! rounded-none! bg-transparent! p-0! text-sm leading-relaxed text-[var(--dcf-harness-fg)] shadow-none! ring-0! outline-none! focus:border-0! focus:shadow-none! focus:ring-0! focus:outline-none! focus-visible:border-0! focus-visible:shadow-none! focus-visible:ring-0! focus-visible:outline-none! disabled:border-0! disabled:shadow-none! disabled:ring-0! disabled:outline-none! disabled:cursor-not-allowed',
  actions: 'flex items-center justify-between gap-4',
  start: 'flex min-w-0 items-center gap-2',
  end: 'flex min-w-0 items-center justify-end gap-2',
  hint: 'sr-only',
  send: 'dcf-touch-target-hit inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--dcf-harness-fg)] text-[var(--dcf-harness-bg)] outline-none hover:opacity-90 focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed forced-colors:forced-color-adjust-auto',
  stop: 'dcf-touch-target-hit inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--dcf-harness-fg)] text-[var(--dcf-harness-bg)] outline-none hover:opacity-90 focus-visible:ring-3 focus-visible:ring-[var(--dcf-harness-alias-border-focus)] disabled:cursor-not-allowed forced-colors:forced-color-adjust-auto',
  stopping: 'cursor-progress opacity-50 motion-safe:animate-pulse',
  background: {
    none: '',
    transparent: 'bg-transparent',
    default: 'bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
    primary: 'bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)]',
    tertiary: 'bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)]',
    success:
      'bg-[var(--dcf-harness-color-success)] text-[var(--dcf-harness-color-text-on-success)]',
    danger: 'bg-[var(--dcf-harness-color-danger)] text-[var(--dcf-harness-alias-text-on-danger)]',
    error: 'bg-[var(--dcf-harness-color-danger)] text-[var(--dcf-harness-alias-text-on-danger)]',
    light: 'border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-fg)]',
    dark: 'bg-[var(--dcf-harness-fg)] text-[var(--dcf-harness-bg)]',
  },
  sendGlyph: '',
  stopGlyph: '',
} as const satisfies IChatComposerTheme;

/** Utility classes of the mention highlight layer drawn under the composer textarea. */
export interface IChatComposerMentionTheme {
  /** Shared grid box around the layer and the textarea. */
  readonly wrap: string;
  /** Grid cell of the textarea, sharing the single grid track with the layer. */
  readonly field: string;
  /** Pointer-transparent layer hidden from assistive technology and forced colours; scrolls with the textarea. */
  readonly layer: string;
  /** Layer text layout matching the textarea wrapping. */
  readonly text: string;
  /** Highlighted known `@path` token: brand-derived readable colour and hover tint. */
  readonly mention: string;
  /** Textarea state: transparent text with a visible caret and selection over the layer. */
  readonly inputTransparent: string;
}

/**
 * Highlight layer theme of the composer. Mention links use the derived brand-primary shade token
 * (tokens.css), the same colour as the sent-message references.
 */
export const chatComposerMentionTheme = {
  wrap: 'grid w-full grid-cols-1',
  field: 'col-start-1 row-start-1 min-w-0',
  layer:
    'pointer-events-none col-start-1 row-start-1 h-0 min-h-full min-w-0 overflow-hidden [scrollbar-gutter:stable] forced-colors:hidden',
  text: 'min-w-0 whitespace-pre-wrap break-words',
  mention:
    'rounded-[var(--dcf-harness-radius-sm)] text-[var(--dcf-harness-color-brand-primary-shade)] data-[hover=true]:bg-[color-mix(in_oklch,var(--dcf-harness-color-brand-primary)_15%,transparent)]',
  inputTransparent:
    'text-transparent! caret-[var(--dcf-harness-fg)] [scrollbar-gutter:stable] forced-colors:text-[CanvasText]!',
} as const satisfies IChatComposerMentionTheme;
