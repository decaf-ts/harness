import { describe, expect, it } from 'vitest';
import { addTab, geometry, keepTabs, leaves, moveTab, removeTab, setRatio, zoneAt } from './split-tree';
import type { PaneNode } from './split-tree';

const root: PaneNode = { id: 'root', tabs: ['a', 'b'], active: 'a' };
const panes = (node: PaneNode) => leaves(node).map((leaf) => leaf.tabs);

describe('right panel split tree', () => {
  it('[C86] splits at an edge, joins at the centre and drops an empty pane', () => {
    const split = moveTab(root, 'b', 'root', 'right', 'n1');
    expect(panes(split)).toEqual([['a'], ['b']]);
    expect(geometry(split).panes.map((pane) => pane.rect.x)).toEqual([0, 0.5]);
    expect(geometry(setRatio(split, 'n1-split', 0.01)).panes[0].rect.w).toBeCloseTo(0.15);
    expect(panes(moveTab(split, 'b', 'root', 'center', 'n2'))).toEqual([['a', 'b']]);
    expect(panes(removeTab(split, 'a'))).toEqual([['b']]);
    expect(panes(moveTab(root, 'a', 'root', 'up', 'n3'))).toEqual([['a'], ['b']]);
    expect(panes(keepTabs(addTab(split, 'root', 'c'), new Set(['c'])))).toEqual([['c']]);
    expect(zoneAt(1, 50, { width: 100, height: 100 })).toBe('left');
    expect(zoneAt(50, 99, { width: 100, height: 100 })).toBe('down');
    expect(zoneAt(50, 50, { width: 100, height: 100 })).toBe('center');
  });
});
