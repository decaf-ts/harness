/**
 * @module components/root-shell/bottom/theme
 * @description Theme of the shell bottom region.
 */

/**
 * @description Tailwind class slots of the shell bottom region.
 * @summary Placement uses explicit `[grid-column]`/`[grid-row]` utilities on the shell grid
 * (the host is `display: contents`). `hidden` is a separate set, never stacked on `visible`.
 * @property {string} visible - Region classes while shown.
 * @property {string} hidden - Region classes while hidden.
 * @interface IShellBottomTheme
 * @memberOf module:components/root-shell/bottom/theme
 */
export interface IShellBottomTheme {
  readonly visible: string;
  readonly hidden: string;
}

/**
 * @description Theme of the shell bottom region.
 * @const shellBottomTheme
 * @type {IShellBottomTheme}
 * @memberOf module:components/root-shell/bottom/theme
 */
export const shellBottomTheme = {
  visible: 'min-w-0 px-4 py-3 empty:hidden [grid-column:2] [grid-row:5]',
  hidden: 'hidden',
} as const satisfies IShellBottomTheme;
