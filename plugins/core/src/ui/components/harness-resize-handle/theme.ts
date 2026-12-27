/**
 * @module harness-core/ui/components/harness-resize-handle/theme
 * @description Theme of the shell resize handle.
 */
/** Edge of a region a resize handle sits on. */
export type ShellResizeEdge = 'start' | 'end' | 'top' | 'bottom' | 'corner';

/**
 * @description Tailwind class slots of the resize handle, one placement per edge.
 * @summary The handle is an absolutely positioned hit area on the inner edge of its region
 * (the region is `relative`). Hit areas sit fully INSIDE the region box: regions clip overflow,
 * so an outward offset would leave only half of the handle grabbable. Each edge entry carries its own cursor and size; colors come from
 * the palette with the `dark:` pair in the same string.
 * @property {Record<ShellResizeEdge, string>} edge - Placement and cursor per edge.
 * @property {string} glow - Added to a `start`/`end` handle with `glow`: a 2px bar centred in the hit area, a primary
 * gradient 72px long around `--dcf-resize-glow-y` (the pointer height; the middle without a pointer), shown on hover, drag and keyboard focus.
 * @interface IShellResizeHandleTheme
 * @memberOf module:harness-core/ui/components/harness-resize-handle/theme
 */
export interface IShellResizeHandleTheme {
  readonly edge: Readonly<Record<ShellResizeEdge, string>>;
  readonly glow: string;
}

const base =
  'absolute z-10 touch-none select-none bg-transparent focus-visible:outline-hidden';

/**
 * @description Classes of a resizable region: its own border line turns primary (light primary in
 * both palettes, same width) while the handle of that side is hovered, keyboard focused or dragged.
 * @const shellResizeBorder
 * @type {string}
 * @memberOf module:harness-core/ui/components/harness-resize-handle/theme
 */
export const shellResizeBorder =
  'has-[>ngx-decaf-harness-resize-handle>[data-edge=start]:is(:hover,:focus-visible,:active)]:border-l-primary-500 has-[>ngx-decaf-harness-resize-handle>[data-edge=end]:is(:hover,:focus-visible,:active)]:border-r-primary-500 has-[>ngx-decaf-harness-resize-handle>[data-edge=top]:is(:hover,:focus-visible,:active)]:border-t-primary-500 has-[>ngx-decaf-harness-resize-handle>[data-edge=bottom]:is(:hover,:focus-visible,:active)]:border-b-primary-500 has-[>ngx-decaf-harness-resize-handle>[data-edge=corner]:is(:hover,:focus-visible,:active)]:border-r-primary-500 has-[>ngx-decaf-harness-resize-handle>[data-edge=corner]:is(:hover,:focus-visible,:active)]:border-b-primary-500';

/**
 * @description Theme of the shell resize handle.
 * @const shellResizeHandleTheme
 * @type {IShellResizeHandleTheme}
 * @memberOf module:harness-core/ui/components/harness-resize-handle/theme
 */
export const shellResizeHandleTheme = {
  edge: {
    end: `${base} inset-y-0 end-0 w-2 cursor-col-resize`,
    start: `${base} inset-y-0 start-0 w-2 cursor-col-resize`,
    top: `${base} inset-x-0 top-0 h-2 cursor-row-resize`,
    bottom: `${base} inset-x-0 bottom-0 h-2 cursor-row-resize`,
    corner: `${base} bottom-0 end-0 z-20 size-4 rounded-sm cursor-nwse-resize`,
  },
  glow: 'after:pointer-events-none after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:rounded-[2px] after:text-primary-500 after:bg-[linear-gradient(to_bottom,transparent_calc(var(--dcf-resize-glow-y,50%)_-_36px),currentColor_calc(var(--dcf-resize-glow-y,50%)_-_8px),currentColor_calc(var(--dcf-resize-glow-y,50%)_+_8px),transparent_calc(var(--dcf-resize-glow-y,50%)_+_36px))] after:opacity-0 hover:after:opacity-100 active:after:opacity-100 focus-visible:after:opacity-100',
} as const satisfies IShellResizeHandleTheme;
