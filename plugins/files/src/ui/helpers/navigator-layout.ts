/**
 * @module harness-files/ui/helpers/navigator-layout
 * @description Geometry and layout mode of the files navigator.
 * @summary Implements the dsh breakpoints and width clamps: `push` from 560 px
 * up (beside the file view), `overlay` from 400 px up to 559 px (floating over
 * the file view's right part) and `fill` under 400 px (covering the whole row).
 * The default tree width is 260 px, the minimum 180 px when the row allows it,
 * and the maximum the component width less 336 px in push mode and less 120 px
 * in overlay mode (AC 29, AC 30).
 */

/** Minimum component width that lays the tree beside the file view. */
export const NAVIGATOR_PUSH_MIN_WIDTH = 560;
/** Minimum component width that floats the tree over the file view. */
export const NAVIGATOR_OVERLAY_MIN_WIDTH = 400;
/** Default tree width in pixels. */
export const NAVIGATOR_DEFAULT_WIDTH = 260;
/** Minimum tree width in pixels when the row allows it. */
export const NAVIGATOR_MIN_WIDTH = 180;
/** Width reserved for the file view in push mode. */
export const NAVIGATOR_PUSH_RESERVE = 336;
/** Width reserved for the file view in overlay mode. */
export const NAVIGATOR_OVERLAY_RESERVE = 120;
/** Keyboard resize step in pixels. */
export const NAVIGATOR_STEP = 20;

/** How the tree sits relative to the open file view. */
export type NavigatorLayoutMode = "push" | "overlay" | "fill";

/** Width bounds and mode of the tree at one component width. */
export interface NavigatorGeometry {
  /** Layout mode for the component width. */
  readonly mode: NavigatorLayoutMode;
  /** Width requested before clamping (default 260 px). */
  readonly preferred: number;
  /** Minimum tree width in pixels. */
  readonly min: number;
  /** Maximum tree width in pixels. */
  readonly max: number;
  /** Preferred width clamped inside `[min, max]`. */
  readonly width: number;
  /** Measured component width in pixels. */
  readonly containerWidth: number;
}

/**
 * @description Layout mode for a measured component width
 * @param {number} containerWidth - measured width of the component in pixels.
 * @returns {NavigatorLayoutMode} `push`, `overlay` or `fill`.
 * @function navigatorLayoutMode
 * @memberOf module:harness-files/ui/helpers/navigator-layout
 */
export function navigatorLayoutMode(
  containerWidth: number
): NavigatorLayoutMode {
  if (containerWidth >= NAVIGATOR_PUSH_MIN_WIDTH) return "push";
  if (containerWidth >= NAVIGATOR_OVERLAY_MIN_WIDTH) return "overlay";
  return "fill";
}

/**
 * @description Clamp a tree width inside the geometry bounds
 * @param {number} width - requested width in pixels.
 * @param {{ min: number; max: number }} bounds - geometry bounds.
 * @returns {number} the clamped width.
 * @function clampNavigatorWidth
 * @memberOf module:harness-files/ui/helpers/navigator-layout
 */
export function clampNavigatorWidth(
  width: number,
  bounds: { readonly min: number; readonly max: number }
): number {
  const finite = Number.isFinite(width) ? width : bounds.min;
  return Math.min(Math.max(finite, bounds.min), bounds.max);
}

/**
 * @description Compute the navigator geometry at one component width
 * @param {number} containerWidth - measured component width in pixels.
 * @param {number} [preferred=260] - requested tree width in pixels.
 * @returns {NavigatorGeometry} mode, bounds and clamped width.
 * @function navigatorGeometry
 * @memberOf module:harness-files/ui/helpers/navigator-layout
 */
export function navigatorGeometry(
  containerWidth: number,
  preferred: number = NAVIGATOR_DEFAULT_WIDTH
): NavigatorGeometry {
  const safeWidth = Math.max(0, Number.isFinite(containerWidth) ? containerWidth : 0);
  const mode = navigatorLayoutMode(safeWidth);
  const rawMax =
    mode === "push"
      ? safeWidth - NAVIGATOR_PUSH_RESERVE
      : mode === "overlay"
        ? safeWidth - NAVIGATOR_OVERLAY_RESERVE
        : safeWidth;
  const max = Math.max(0, rawMax);
  const min = Math.min(NAVIGATOR_MIN_WIDTH, max);
  const requested = Number.isFinite(preferred)
    ? preferred
    : NAVIGATOR_DEFAULT_WIDTH;
  const width = clampNavigatorWidth(requested, { min, max });
  return {
    mode,
    preferred: requested,
    min,
    max,
    width,
    containerWidth: safeWidth,
  };
}
