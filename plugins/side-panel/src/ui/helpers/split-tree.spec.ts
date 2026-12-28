import { describe, expect, it } from 'vitest';
import { addTab, besideOf, geometry, keepTabs, leaves, moveTab, removeTab, setRatio, zoneAt } from './split-tree';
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

describe('besideOf', () => {
  const leaf = (id: string): PaneNode => ({ id, tabs: [id], active: id });
  const split = (dir: 'row' | 'column', first: PaneNode, second: PaneNode): PaneNode => ({ id: `${first.id}|${second.id}`, dir, ratio: 0.5, first, second });
  const a = leaf('a');
  const b = leaf('b');
  const c = leaf('c');

  it.each<[string, PaneNode, string, string | undefined]>([
    ['a lone pane', a, 'a', undefined],
    ['the left of a row', split('row', a, b), 'a', 'b'],
    ['the right of a row', split('row', a, b), 'b', 'a'],
    ['a column: below is not beside', split('column', a, b), 'a', undefined],
    ['nested: the nearest row, its last leaf on the left', split('row', split('row', a, b), c), 'c', 'b'],
    ['nested: a column inside a row', split('row', split('column', a, b), c), 'b', 'c'],
    ['nested: the first leaf on the right', split('row', a, split('column', b, c)), 'a', 'b'],
    ['nested: the inner row wins', split('row', a, split('row', b, c)), 'b', 'c'],
    ['a tab that is not there', split('row', a, b), 'z', undefined],
  ])('%s', (_name, tree, tab, expected) => {
    expect(besideOf(tree, tab)?.id).toBe(expected);
  });
});
