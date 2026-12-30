import type { GenuiPopover } from '../../../shared/genui/spec';

/** Where a popover opens: a side of the trigger, centred or lined up with its start or end. */
export type PopoverPlacement = NonNullable<GenuiPopover['placement']>;
type Side = 'top' | 'right' | 'bottom' | 'left';
type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
interface Size {
  width: number;
  height: number;
}

/** Room between the trigger and the panel. */
const GAP = 8;
/** Room kept free at every edge of the viewport. */
const EDGE = 12;

/** What to try, in order, when the asked side has no room; beside the trigger may not fit at all on a narrow screen. */
const SIDES: Readonly<Record<Side, readonly Side[]>> = {
  top: ['top', 'bottom'],
  bottom: ['bottom', 'top'],
  left: ['left', 'right', 'bottom', 'top'],
  right: ['right', 'left', 'bottom', 'top'],
};

/**
 * @description Places a panel by its trigger, inside the viewport
 * @summary Takes the asked side when the panel fits there, else the first of {@link SIDES} where it does, else the one with
 * more height, where the panel is cut and scrolls.
 * @param {PopoverPlacement} placement - The asked placement.
 * @param {Box} anchor - Rectangle of the trigger, in the viewport.
 * @param {Size} panel - Full size of the panel.
 * @param {Size} viewport - Size of the viewport.
 * @return {Object} The side taken, the position in pixels and the height the panel may have.
 */
export function placePopover(
  placement: PopoverPlacement,
  anchor: Box,
  panel: Size,
  viewport: Size
): { side: Side; left: number; top: number; maxHeight: number } {
  const [asked, align] = placement.split('-') as [Side, ('start' | 'end')?];
  const room: Record<Side, number> = {
    top: anchor.top - GAP - EDGE,
    bottom: viewport.height - anchor.bottom - GAP - EDGE,
    left: anchor.left - GAP - EDGE,
    right: viewport.width - anchor.right - GAP - EDGE,
  };
  const vertical = (side: Side): boolean => side === 'top' || side === 'bottom';
  const sides = SIDES[asked] ?? SIDES.top;
  const side =
    sides.find((candidate) => (vertical(candidate) ? panel.height : panel.width) <= room[candidate]) ??
    (room.top > room.bottom ? 'top' : 'bottom');

  const maxHeight = Math.max(0, vertical(side) ? room[side] : viewport.height - 2 * EDGE);
  const height = Math.min(panel.height, maxHeight);
  /** Position along the edge of the trigger. */
  const along = (start: number, end: number, size: number): number =>
    align === 'start' ? start : align === 'end' ? end - size : (start + end - size) / 2;
  const inside = (value: number, size: number, limit: number): number =>
    Math.max(EDGE, Math.min(value, limit - EDGE - size));

  if (vertical(side)) {
    const left = inside(along(anchor.left, anchor.right, panel.width), panel.width, viewport.width);
    return { side, left, top: side === 'top' ? anchor.top - GAP - height : anchor.bottom + GAP, maxHeight };
  }
  const top = inside(along(anchor.top, anchor.bottom, height), height, viewport.height);
  return { side, left: side === 'left' ? anchor.left - GAP - panel.width : anchor.right + GAP, top, maxHeight };
}
