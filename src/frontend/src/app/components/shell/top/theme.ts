/**
 * @module components/root-shell/top/theme
 * @description Theme of the shell top region.
 */

/**
 * @description Tailwind class slots of the shell top region.
 * @summary Placement uses explicit `[grid-column]`/`[grid-row]` utilities on the shell grid
 * (the host is `display: contents`). `hidden` is a separate set, never stacked on `visible`.
 * @property {string} visible - Region classes while shown.
 * @property {string} hidden - Region classes while hidden.
 * @interface IShellTopTheme
 * @memberOf module:components/root-shell/top/theme
 */
export interface IShellTopTheme {
  readonly visible: string;
  readonly hidden: string;
}

/**
 * @description Theme of the shell top region.
 * @const shellTopTheme
 * @type {IShellTopTheme}
 * @memberOf module:components/root-shell/top/theme
 */
export const shellTopTheme = {
  visible: 'flex min-w-0 items-center gap-2 px-0 py-0 empty:hidden [grid-column:2] [grid-row:2]',
  hidden: 'hidden',
} as const satisfies IShellTopTheme;
