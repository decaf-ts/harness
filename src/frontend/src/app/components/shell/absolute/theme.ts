/**
 * @module components/root-shell/absolute/theme
 * @description Theme of the shell absolute region.
 */

/**
 * @description Tailwind class slots of the shell absolute region.
 * @summary Placement uses explicit `[grid-column]`/`[grid-row]` utilities on the shell grid
 * (the host is `display: contents`). `hidden` is a separate set, never stacked on `visible`.
 * @property {string} visible - Region classes while shown.
 * @property {string} hidden - Region classes while hidden.
 * @interface IShellAbsoluteTheme
 * @memberOf module:components/root-shell/absolute/theme
 */
export interface IShellAbsoluteTheme {
  readonly visible: string;
  readonly hidden: string;
}

/**
 * @description Theme of the shell absolute region.
 * @const shellAbsoluteTheme
 * @type {IShellAbsoluteTheme}
 * @memberOf module:components/root-shell/absolute/theme
 */
export const shellAbsoluteTheme = {
  visible: 'pointer-events-none absolute inset-0 z-30 *:pointer-events-auto',
  hidden: 'hidden',
} as const satisfies IShellAbsoluteTheme;
