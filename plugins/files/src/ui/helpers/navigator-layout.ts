/**
 * @module harness-files/ui/helpers/navigator-layout
 * @description Geometry and layout mode of the tree docked beside a file.
 * @summary The tree sits on the right,
 * 240 px wide, from 160 to 480 px; under 400 px of panel it covers the file
 * (AC 215, AC 216).
 */

/** Narrowest component that lays the tree beside the file view. */
export const NAVIGATOR_SIDE_MIN_WIDTH = 400;
/** Default tree width in pixels. */
export const NAVIGATOR_DEFAULT_WIDTH = 240;
/** Minimum tree width in pixels. */
export const NAVIGATOR_MIN_WIDTH = 160;
/** Maximum tree width in pixels. */
export const NAVIGATOR_MAX_WIDTH = 480;
/** Keyboard resize step in pixels. */
export const NAVIGATOR_STEP = 20;

/** How the tree sits relative to the open file view. */
export type NavigatorLayoutMode = "side" | "cover";

/** Width bounds and mode of the tree at one component width. */
export interface NavigatorGeometry {
  /** Layout mode for the component width. */
  readonly mode: NavigatorLayoutMode;
  /** Width requested before clamping. */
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
 * @returns {NavigatorLayoutMode} `side` or `cover`.
 * @function navigatorLayoutMode
 * @memberOf module:harness-files/ui/helpers/navigator-layout
 */
export function navigatorLayoutMode(containerWidth: number): NavigatorLayoutMode {
  return containerWidth >= NAVIGATOR_SIDE_MIN_WIDTH ? "side" : "cover";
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
 * @param {number} [preferred=240] - requested tree width in pixels.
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
  const max = Math.min(NAVIGATOR_MAX_WIDTH, safeWidth);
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
