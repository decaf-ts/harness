import type { ElementColor } from '@decaf-ts/for-angular';

/** Background choices of the composer card: every library surface colour plus `none` (transparent). */
export type ChatComposerBackground = ElementColor | 'none';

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
  /** Surface fill classes per background choice; `none` keeps the card transparent. */
  readonly background: Readonly<Partial<Record<ChatComposerBackground, string>>>;
  /** Optional custom send glyph class (for example a CSS mask); empty keeps the sprite icon. */
  readonly sendGlyph: string;
  /** Optional custom stop glyph class (for example a CSS mask); empty keeps the sprite icon. */
  readonly stopGlyph: string;
}

export const chatComposerTheme = {
  root: 'dcf-chat-composer flex w-full flex-col gap-4 rounded-2xl border border-gray-200 p-4 shadow-theme-xs transition-colors focus-within:border-primary-300 focus-within:ring-3 focus-within:ring-primary-500/10 dark:border-gray-800 dark:focus-within:border-primary-400 dark:focus-within:ring-primary-400/10 motion-reduce:transition-none',
  label: 'sr-only',
  input:
    'min-h-20 max-h-36 w-full resize-none border-0! rounded-none! bg-transparent! p-0! text-sm leading-relaxed text-gray-900 shadow-none! ring-0! outline-none! focus:border-0! focus:shadow-none! focus:ring-0! focus:outline-none! focus-visible:border-0! focus-visible:shadow-none! focus-visible:ring-0! focus-visible:outline-none! disabled:border-0! disabled:shadow-none! disabled:ring-0! disabled:outline-none! disabled:cursor-not-allowed dark:text-gray-100',
  actions: 'flex items-center justify-between gap-4',
  start: 'flex min-w-0 items-center gap-2',
  end: 'flex min-w-0 items-center justify-end gap-2',
  hint: 'sr-only',
  send: 'dcf-touch-target-hit inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-900 text-white outline-none hover:bg-gray-800 focus-visible:ring-3 focus-visible:ring-primary-500/20 disabled:cursor-not-allowed dark:bg-gray-200 dark:text-gray-900 dark:hover:bg-white dark:focus-visible:ring-primary-400/30 forced-colors:forced-color-adjust-auto',
  stop: 'dcf-touch-target-hit inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-900 text-white outline-none hover:bg-gray-800 focus-visible:ring-3 focus-visible:ring-primary-500/20 disabled:cursor-not-allowed dark:bg-gray-200 dark:text-gray-900 dark:hover:bg-white dark:focus-visible:ring-primary-400/30 forced-colors:forced-color-adjust-auto',
  background: {
    none: '',
    transparent: 'bg-transparent',
    default: 'bg-white text-gray-900 dark:bg-white/[0.03]',
    primary: 'bg-primary-500 text-white',
    secondary: 'bg-secondary-light-500 text-white',
    tertiary: 'bg-cyan-600 text-white',
    success: 'bg-success-500 text-white',
    warning: 'bg-warning-500 text-white',
    info: 'bg-secondary-light-500 text-white',
    danger: 'bg-error-500 text-white',
    error: 'bg-error-500 text-white',
    light: 'border-gray-200 bg-gray-100 text-gray-700 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-300',
    medium: 'bg-gray-500 text-white',
    dark: 'bg-gray-900 text-white',
  },
  sendGlyph: '',
  stopGlyph: '',
} as const satisfies IChatComposerTheme;
