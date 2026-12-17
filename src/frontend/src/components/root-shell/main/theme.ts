/**
 * @module components/root-shell/main/theme
 * @description Theme of the shell main region.
 */

/**
 * @description Tailwind class slots of the shell main region.
 * @summary Placement uses explicit `[grid-column]`/`[grid-row]` utilities on the shell grid
 * (the host is `display: contents`). `hidden` is a separate set, never stacked on `visible`.
 * @property {string} visible - Region classes while shown.
 * @property {string} hidden - Region classes while hidden.
 * @interface IShellMainTheme
 * @memberOf module:components/root-shell/main/theme
 */
export interface IShellMainTheme {
  readonly visible: string;
  readonly hidden: string;
}

/**
 * @description Theme of the shell main region.
 * @const shellMainTheme
 * @type {IShellMainTheme}
 * @memberOf module:components/root-shell/main/theme
 */
export const shellMainTheme = {
  visible: 'min-h-0 min-w-0 overflow-auto [grid-column:2] [grid-row:4]',
  hidden: 'hidden',
} as const satisfies IShellMainTheme;
