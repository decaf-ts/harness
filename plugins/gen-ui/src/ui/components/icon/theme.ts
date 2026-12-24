/**
 * @module gen-ui/components/icon/theme
 * @description Tailwind class slots of the GenUI icon.
 */

/**
 * @description Colour keys of an `icon` node. A tone that is not here takes the colour of the text around it.
 * @typedef {('muted'|'danger'|'success'|'warning'|'info')} GenuiIconTone
 * @memberOf module:gen-ui/components/icon/theme
 */
export type GenuiIconTone = 'muted' | 'danger' | 'success' | 'warning' | 'info';

/**
 * @description Tailwind class slots rendered by the GenUI icon.
 * @property {string} root - Box of the icon, joined with the tone, the plate and `className`.
 * @property {string} tile - Rounded square plate, tinted with the colour of the icon.
 * @property {Readonly<Record<GenuiIconTone, string>>} tones - Colour by tone.
 * @property {string} glyph - The drawing.
 * @property {string} dot - Neutral dot of an unknown name, or of one still loading.
 * @interface IGenuiIconTheme
 * @memberOf module:gen-ui/components/icon/theme
 */
export interface IGenuiIconTheme {
  readonly root: string;
  readonly tile: string;
  readonly tones: Readonly<Record<GenuiIconTone, string>>;
  readonly glyph: string;
  readonly dot: string;
}

/**
 * @description Theme of the GenUI icon.
 * @const genuiIconTheme
 * @type {IGenuiIconTheme}
 * @memberOf module:gen-ui/components/icon/theme
 */
export const genuiIconTheme = {
  root: 'inline-flex shrink-0 items-center justify-center align-middle leading-none',
  tile: 'rounded-[10px] bg-current/10',
  tones: {
    muted: 'text-gray-600 dark:text-gray-400',
    danger: 'text-error-700 dark:text-error-400',
    success: 'text-success-700 dark:text-success-400',
    warning: 'text-warning-700 dark:text-warning-400',
    info: 'text-primary-700 dark:text-primary-300',
  },
  glyph: 'block',
  dot: 'block rounded-full bg-current opacity-55',
} as const satisfies IGenuiIconTheme;
