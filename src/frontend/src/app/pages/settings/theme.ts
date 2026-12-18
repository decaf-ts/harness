/**
 * @module app/pages/settings/theme
 * @description Tailwind class slots of the settings page.
 * @summary Holds the constants, interfaces and types that belong only to
 * {@link SettingsPageComponent}. Every slot is a plain Tailwind utility string; colour utilities
 * carry their `dark:` counterpart and come from the library palette. Variant slots repeat the
 * base layout, typography and focus tokens they compose so no two equal-specificity colour
 * utilities compete on one element.
 */
export interface ISettingsPageTheme {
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
  /** Detail definition list. */
  details: string;
  /** One detail label/value row. */
  detailRow: string;
  /** Detail label. */
  detailLabel: string;
  /** Detail value. */
  detailValue: string;
}

/** Tailwind class slots of {@link SettingsPageComponent}. */
export const settingsPageTheme = {
  root: 'flex w-full flex-col gap-4 text-sm text-gray-700 dark:text-gray-200',
  state:
    'flex min-h-40 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-gray-200 p-6 text-center dark:border-gray-700',
  stateError:
    'flex min-h-40 flex-col items-center justify-center gap-2 rounded-lg border border-error-200 bg-error-50 p-6 text-center dark:border-error-500/30 dark:bg-error-500/[0.08]',
  stateText: 'text-gray-500 dark:text-gray-400',
  stateDetail: 'break-words text-error-700 dark:text-error-400',
  details: 'flex flex-col gap-2 pt-3',
  detailRow: 'flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-4',
  detailLabel: 'w-24 shrink-0 text-xs font-medium text-gray-500 dark:text-gray-400',
  detailValue: 'break-words text-gray-900 dark:text-white',
} as const satisfies ISettingsPageTheme;
