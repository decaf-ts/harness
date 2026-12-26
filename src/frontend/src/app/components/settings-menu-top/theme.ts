/**
 * @module app/components/settings-menu-top/theme
 * @description Tailwind class slots of the top of the Settings menu.
 */

/**
 * @description Tailwind class slots rendered by the top of the Settings menu.
 * @property {string} root - Column of the search and of the actions, in the open menu and the drawer.
 * @property {string} rail - That column in the collapsed rail.
 * @property {string} railSearch - Square magnifier button of the rail.
 * @property {string} icon - Glyph of the magnifier.
 * @property {string} empty - Line shown when no section matches the search.
 * @interface ISettingsMenuTopTheme
 * @memberOf module:app/components/settings-menu-top/theme
 */
export interface ISettingsMenuTopTheme {
  readonly root: string;
  readonly rail: string;
  readonly railSearch: string;
  readonly icon: string;
  readonly empty: string;
}

/**
 * @description Theme of the top of the Settings menu.
 * @const settingsMenuTopTheme
 * @type {ISettingsMenuTopTheme}
 * @memberOf module:app/components/settings-menu-top/theme
 */
export const settingsMenuTopTheme = {
  root: 'flex w-full min-w-0 flex-col gap-3',
  rail: 'flex w-full flex-col items-center gap-1',
  railSearch:
    'inline-flex size-(--dcf-control-height) shrink-0 cursor-pointer items-center justify-center rounded-lg text-menu-muted hover:bg-menu-hover hover:text-menu-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-menu-text',
  icon: 'shrink-0 text-[length:calc(var(--dcf-control-height)*4/9)]',
  empty: 'px-2.5 text-theme-sm text-menu-muted',
} as const satisfies ISettingsMenuTopTheme;
