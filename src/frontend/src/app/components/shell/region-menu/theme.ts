/**
 * @module components/root-shell/region-menu/theme
 * @description Theme of the shell region menu.
 */

/**
 * @description Tailwind class slots of the region menu.
 * @property {string} root - Positioning context of the trigger and the panel.
 * @property {string} trigger - Icon-only trigger button (`dropdown-toggle` is the library
 * dropdown's documented own-toggle hook, not a styling class).
 * @property {string} panel - Dropdown panel skin and placement (passed as `baseClassName`).
 * @property {string} heading - "Move to" caption.
 * @property {string} positions - Row of the four position items.
 * @property {string} position - One position item.
 * @property {string} positionCurrent - Current position item (separate set, never stacked).
 * @property {string} separator - Divider between groups.
 * @property {string} item - Text item with icon, label and optional shortcut.
 * @property {string} itemLabel - Label of a text item.
 * @property {string} shortcut - Shortcut hint of a text item.
 * @interface IShellRegionMenuTheme
 * @memberOf module:components/root-shell/region-menu/theme
 */
export interface IShellRegionMenuTheme {
  readonly root: string;
  readonly trigger: string;
  readonly panel: string;
  readonly heading: string;
  readonly positions: string;
  readonly position: string;
  readonly positionCurrent: string;
  readonly separator: string;
  readonly item: string;
  readonly itemLabel: string;
  readonly shortcut: string;
}

const focus =
  'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400';

/**
 * @description Theme of the shell region menu.
 * @const shellRegionMenuTheme
 * @type {IShellRegionMenuTheme}
 * @memberOf module:components/root-shell/region-menu/theme
 */
export const shellRegionMenuTheme = {
  root: 'relative',
  trigger: `dropdown-toggle inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 ${focus} dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-white`,
  panel:
    'absolute end-0 top-full z-[1100] mt-1 w-64 rounded-xl border border-gray-200 bg-white p-2 text-sm text-gray-900 shadow-lg dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100',
  heading: 'px-2 pb-1 pt-0.5 text-gray-500 dark:text-gray-400',
  positions: 'flex items-center gap-1 px-1 pb-1',
  position: `inline-flex size-9 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focus} dark:text-gray-300 dark:hover:bg-white/[0.06]`,
  positionCurrent: `inline-flex size-9 items-center justify-center rounded-lg bg-gray-100 text-gray-900 ${focus} dark:bg-white/[0.1] dark:text-white`,
  separator: 'my-1 h-px bg-gray-200 dark:bg-gray-700',
  item: `flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 ${focus} dark:hover:bg-white/[0.06]`,
  itemLabel: 'flex-1',
  shortcut: 'text-gray-500 dark:text-gray-400',
} as const satisfies IShellRegionMenuTheme;
