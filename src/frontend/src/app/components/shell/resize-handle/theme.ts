/**
 * @module components/root-shell/resize-handle/theme
 * @description Theme of the shell resize handle.
 */
import type { ShellResizeEdge } from '../types';

/**
 * @description Tailwind class slots of the resize handle, one placement per edge.
 * @summary The handle is an absolutely positioned hit area on the inner edge of its region
 * (the region is `relative`). Hit areas sit fully INSIDE the region box: regions clip overflow,
 * so an outward offset would leave only half of the handle grabbable. Each edge entry carries its own cursor and size; colors come from
 * the palette with the `dark:` pair in the same string.
 * @property {Record<ShellResizeEdge, string>} edge - Placement and cursor per edge.
 * @interface IShellResizeHandleTheme
 * @memberOf module:components/root-shell/resize-handle/theme
 */
export interface IShellResizeHandleTheme {
  readonly edge: Readonly<Record<ShellResizeEdge, string>>;
}

const base =
  'absolute z-10 touch-none select-none bg-transparent transition-colors hover:bg-primary-500/40 focus-visible:bg-primary-500/60 focus-visible:outline-hidden active:bg-primary-500/60 motion-reduce:transition-none dark:hover:bg-primary-400/40 dark:focus-visible:bg-primary-400/60';

/**
 * @description Theme of the shell resize handle.
 * @const shellResizeHandleTheme
 * @type {IShellResizeHandleTheme}
 * @memberOf module:components/root-shell/resize-handle/theme
 */
export const shellResizeHandleTheme = {
  edge: {
    end: `${base} inset-y-0 end-0 w-2 cursor-col-resize`,
    start: `${base} inset-y-0 start-0 w-2 cursor-col-resize`,
    top: `${base} inset-x-0 top-0 h-2 cursor-row-resize`,
    bottom: `${base} inset-x-0 bottom-0 h-2 cursor-row-resize`,
    corner: `${base} bottom-0 end-0 z-20 size-4 rounded-sm cursor-nwse-resize`,
  },
} as const satisfies IShellResizeHandleTheme;
