/**
 * @module app/pages/settings2/theme
 * @description Tailwind class slots of the settings2 page.
 * @summary Holds the constants and types that belong only to
 * {@link Settings2PageComponent}. Every slot is a plain Tailwind utility string; colour
 * utilities carry their `dark:` counterpart and come from the library palette.
 */
export interface ISettings2PageTheme {
  /** Page column and base text colour. */
  root: string;
  /** Neutral placeholder state box (loading, select-plugin). */
  state: string;
  /** Error state box. */
  stateError: string;
  /** Muted status text. */
  stateText: string;
  /** Error detail text. */
  stateDetail: string;
  /** Body wrapper under a panel card title. */
  panelBody: string;
}

/** Tailwind class slots of {@link Settings2PageComponent}. */
export const settings2PageTheme = {
  root: 'flex w-full flex-col gap-4 text-sm text-gray-700 dark:text-gray-200',
  state:
    'flex min-h-40 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-gray-200 p-6 text-center dark:border-gray-700',
  stateError:
    'flex min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-error-200 bg-error-50 p-6 text-center dark:border-error-500/30 dark:bg-error-500/[0.08]',
  stateText: 'text-gray-500 dark:text-gray-400',
  stateDetail: 'break-words text-error-700 dark:text-error-400',
  panelBody: 'flex flex-col gap-3 pt-3',
} as const satisfies ISettings2PageTheme;
