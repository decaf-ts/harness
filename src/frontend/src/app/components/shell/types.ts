/**
 * @module components/root-shell/types
 * @description Types shared by the root shell and its region components.
 */

/**
 * @description Docked edge of a movable region.
 * @typedef {'left' | 'right' | 'top' | 'bottom'} ShellDockPosition
 * @memberOf module:components/root-shell/types
 */
export type ShellDockPosition = 'left' | 'right' | 'top' | 'bottom';

/**
 * @description Placement of a movable region: one of the docked edges or detached (floating).
 * @typedef {ShellDockPosition | 'floating'} ShellRegionPosition
 * @memberOf module:components/root-shell/types
 */
export type ShellRegionPosition = ShellDockPosition | 'floating';

/**
 * @description Viewport point, in CSS pixels, of a floating region's top-left corner.
 * @interface ShellPoint
 * @memberOf module:components/root-shell/types
 */
export interface ShellPoint {
  x: number;
  y: number;
}

/**
 * @description Edge of a region where its resize handle sits.
 * @summary `end`/`start` are vertical separators (width), `top`/`bottom` horizontal ones
 * (height), `corner` is the bottom-end corner (width and height).
 * @typedef {'start' | 'end' | 'top' | 'bottom' | 'corner'} ShellResizeEdge
 * @memberOf module:components/root-shell/types
 */
export type ShellResizeEdge = 'start' | 'end' | 'top' | 'bottom' | 'corner';

/** Every docked position, in menu order. */
export const SHELL_DOCK_POSITIONS: readonly ShellDockPosition[] = ['left', 'right', 'top', 'bottom'];

/**
 * @description Clamps a number into an inclusive range; `max` below `min` yields `min`.
 * @param {number} value - Value to clamp.
 * @param {number} min - Lower bound.
 * @param {number} max - Upper bound.
 * @returns {number} The clamped value.
 */
export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/** Minimum width in pixels of the right sidebar. */
export const SHELL_RIGHT_MIN_WIDTH = 300;

/**
 * @description Sidebar behaviour a page declares in its route, as `data: { sidebar }`.
 * @summary `fixed`: always expanded, without collapse button. `setting`: follows the user's
 * "Collapsed sidebar" option. Absent: the icon rail when collapsed, whatever the option says.
 */
export type RouteSidebar = 'fixed' | 'setting';

/** Minimum height in pixels of the footer, which holds a terminal. */
export const SHELL_FOOTER_MIN_HEIGHT = 120;
