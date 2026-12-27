/**
 * @module harness-core/ui/components/harness-modal/modal-resize
 * @description Size arithmetic of the harness modal resize handle.
 */

/**
 * @description A size in CSS pixels.
 * @property {number} width - Horizontal size.
 * @property {number} height - Vertical size.
 * @interface IModalSize
 * @memberOf module:harness-core/ui/components/harness-modal/modal-resize
 */
export interface IModalSize {
  readonly width: number;
  readonly height: number;
}

/**
 * @description Size of the dialog after a drag of its resize handle or an arrow key on it.
 * @summary Each axis is the start size plus the distance, kept between `min` and `max`. When the
 * available space is smaller than the minimum, the available space wins.
 * @param {IModalSize} start - dialog size when the drag started, or before the key press.
 * @param {IModalSize} delta - pointer distance since then, or the step of the key.
 * @param {IModalSize} min - smallest allowed size.
 * @param {IModalSize} max - available space (the overlay without its padding).
 * @returns {IModalSize} The clamped size.
 * @function resizeModal
 * @memberOf module:harness-core/ui/components/harness-modal/modal-resize
 */
export function resizeModal(
  start: IModalSize,
  delta: IModalSize,
  min: IModalSize,
  max: IModalSize
): IModalSize {
  const clamp = (axis: keyof IModalSize): number =>
    Math.min(max[axis], Math.max(min[axis], start[axis] + delta[axis]));
  return { width: clamp("width"), height: clamp("height") };
}

/**
 * @description Size change asked by one arrow key on the resize handle.
 * @summary Right and down grow the dialog, left and up shrink it, one axis at a time, as if the
 * handle were dragged that way.
 * @param {string} key - `KeyboardEvent.key` of the pressed key.
 * @param {number} step - pixels per key press.
 * @returns {IModalSize | null} The distance for {@link resizeModal}, or `null` for any other key.
 * @function resizeKeyDelta
 * @memberOf module:harness-core/ui/components/harness-modal/modal-resize
 */
export function resizeKeyDelta(key: string, step: number): IModalSize | null {
  switch (key) {
    case "ArrowRight":
      return { width: step, height: 0 };
    case "ArrowLeft":
      return { width: -step, height: 0 };
    case "ArrowDown":
      return { width: 0, height: step };
    case "ArrowUp":
      return { width: 0, height: -step };
    default:
      return null;
  }
}
