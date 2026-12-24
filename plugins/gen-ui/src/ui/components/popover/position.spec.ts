import { placePopover } from './position';
import type { PopoverPlacement } from './position';

const VIEW = { width: 1000, height: 800 };
const PANEL = { width: 200, height: 100 };
const box = (left: number, top: number, width = 60, height = 20) => ({ left, top, right: left + width, bottom: top + height });
const MIDDLE = box(500, 400);

describe('placePopover', () => {
  it.each<[PopoverPlacement, number, number]>([
    ['top', 430, 292],
    ['top-start', 500, 292],
    ['top-end', 360, 292],
    ['bottom', 430, 428],
    ['bottom-start', 500, 428],
    ['bottom-end', 360, 428],
    ['right', 568, 360],
    ['right-start', 568, 400],
    ['right-end', 568, 320],
    ['left', 292, 360],
    ['left-start', 292, 400],
    ['left-end', 292, 320],
  ])('opens %s of the trigger', (placement, left, top) => {
    expect(placePopover(placement, MIDDLE, PANEL, VIEW)).toMatchObject({ side: placement.split('-')[0], left, top });
  });

  it.each<[PopoverPlacement, ReturnType<typeof box>, string]>([
    ['top', box(500, 50), 'bottom'],
    ['bottom', box(500, 750), 'top'],
    ['left', box(100, 400), 'right'],
    ['right', box(900, 400), 'left'],
  ])('flips %s at the edge of the viewport', (placement, anchor, side) => {
    expect(placePopover(placement, anchor, PANEL, VIEW).side).toBe(side);
  });

  it('opens over or under when there is no room at either side', () => {
    const narrow = { width: 390, height: 800 };
    expect(placePopover('right', box(160, 300), { width: 360, height: 100 }, narrow)).toMatchObject({ side: 'bottom', left: 12 });
    expect(placePopover('left', box(160, 760), { width: 360, height: 100 }, narrow).side).toBe('top');
  });

  it('stays 12 px inside the viewport', () => {
    expect(placePopover('bottom', box(0, 400), PANEL, VIEW).left).toBe(12);
    expect(placePopover('bottom', box(960, 400), PANEL, VIEW).left).toBe(788);
    expect(placePopover('right-end', box(500, 20), PANEL, VIEW).top).toBe(12);
  });

  it('cuts a panel that fits nowhere on the side with more room', () => {
    expect(placePopover('top', box(500, 300), { width: 200, height: 700 }, VIEW)).toEqual({ side: 'bottom', left: 430, top: 328, maxHeight: 460 });
    expect(placePopover('bottom', box(500, 500), { width: 200, height: 700 }, VIEW)).toMatchObject({ side: 'top', top: 12, maxHeight: 480 });
  });

  it('takes the top for a placement it does not know', () => {
    expect(placePopover('middle' as PopoverPlacement, MIDDLE, PANEL, VIEW).side).toBe('top');
  });
});
