/**
 * @module app/pages/settings2/settings2-card.theme
 * @description Tailwind class slots of the settings2 main card.
 * @summary Every slot is a plain Tailwind utility string; colour utilities carry their `dark:`
 * counterpart and come from the library palette.
 */
export interface ISettings2CardTheme {
  /** Card host column and base text colour. */
  root: string;
  /** Humanized selected plugin label. */
  label: string;
  /** Selected plugin route key. */
  key: string;
}

/** Tailwind class slots of {@link Settings2CardComponent}. */
export const settings2CardTheme = {
  root: 'flex w-full flex-col text-sm text-gray-700 dark:text-gray-200',
  label: 'text-base font-semibold text-gray-900 dark:text-gray-100',
  key: 'font-mono text-gray-500 dark:text-gray-400',
} as const satisfies ISettings2CardTheme;
