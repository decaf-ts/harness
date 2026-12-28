/**
 * @module harness-side-panel/ui/helpers/split-tree
 * @description The right panel's panes.
 * @summary A tree of splits whose leaves hold tab ids. Pure: the panel draws each
 * leaf and divider at the rectangle computed here, so a tab that changes pane is
 * moved, not mounted again.
 */

/** One pane: its tabs in strip order and the one on screen. */
export interface PaneLeaf {
  readonly id: string;
  readonly tabs: readonly string[];
  readonly active: string | null;
}

/** Two panes side by side (`row`) or one above the other (`column`). */
export interface PaneSplit {
  readonly id: string;
  readonly dir: "row" | "column";
  /** Share of the first child, between {@link MIN_RATIO} and 1 minus it. */
  readonly ratio: number;
  readonly first: PaneNode;
  readonly second: PaneNode;
}

export type PaneNode = PaneLeaf | PaneSplit;

/** Where a tab is dropped on a pane: an edge splits it, the centre joins it. */
export type DropZone = "left" | "right" | "up" | "down" | "center";

/** Smallest share of a pane. */
export const MIN_RATIO = 0.15;

/** A rectangle in shares (0 to 1) of the panel. */
export interface PaneRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const isSplit = (node: PaneNode): node is PaneSplit => "dir" in node;

/** Leaves in reading order. */
export function leaves(node: PaneNode): PaneLeaf[] {
  return isSplit(node) ? [...leaves(node.first), ...leaves(node.second)] : [node];
}

/** The leaf holding a tab. */
export function leafOf(node: PaneNode, tab: string): PaneLeaf | undefined {
  return leaves(node).find((leaf) => leaf.tabs.includes(tab));
}

/** Replaces one node by id. */
function replace(node: PaneNode, id: string, make: (found: PaneNode) => PaneNode): PaneNode {
  if (node.id === id) return make(node);
  if (!isSplit(node)) return node;
  return { ...node, first: replace(node.first, id, make), second: replace(node.second, id, make) };
}

/** Appends a tab to a pane and shows it. */
export function addTab(node: PaneNode, leaf: string, tab: string): PaneNode {
  return replace(node, leaf, (found) => {
    const pane = found as PaneLeaf;
    return { ...pane, tabs: [...pane.tabs, tab], active: tab };
  });
}

/** Shows a tab in its pane. */
export function activate(node: PaneNode, tab: string): PaneNode {
  const leaf = leafOf(node, tab);
  return leaf ? replace(node, leaf.id, () => ({ ...leaf, active: tab })) : node;
}

/** Removes a tab; a pane left empty goes away, its sibling takes the space. */
export function removeTab(node: PaneNode, tab: string): PaneNode {
  if (isSplit(node)) {
    const first = removeTab(node.first, tab);
    const second = removeTab(node.second, tab);
    if (!isSplit(first) && !first.tabs.length) return second;
    if (!isSplit(second) && !second.tabs.length) return first;
    return { ...node, first, second };
  }
  const index = node.tabs.indexOf(tab);
  if (index < 0) return node;
  const tabs = node.tabs.filter((id) => id !== tab);
  const active = node.active === tab ? (tabs[Math.min(index, tabs.length - 1)] ?? null) : node.active;
  return { ...node, tabs, active };
}

/**
 * @description Moves a tab to a pane, or to a new pane at one of its edges
 * @param {PaneNode} node - panel tree.
 * @param {string} tab - tab id.
 * @param {string} leaf - target pane id.
 * @param {DropZone} zone - edge to split at, or `center` to join.
 * @param {string} id - identity for the new split and pane.
 * @returns {PaneNode} the new tree.
 */
export function moveTab(node: PaneNode, tab: string, leaf: string, zone: DropZone, id: string): PaneNode {
  const from = leafOf(node, tab);
  const target = leaves(node).find((pane) => pane.id === leaf);
  if (!from || !target) return node;
  // Splitting a pane off its only tab, or joining where it already is, changes nothing.
  if (from.id === leaf && (zone === "center" || from.tabs.length === 1)) return activate(node, tab);
  const without = removeTab(node, tab);
  if (zone === "center") return addTab(without, leaf, tab);
  const fresh: PaneLeaf = { id: `${id}-leaf`, tabs: [tab], active: tab };
  const before = zone === "left" || zone === "up";
  return replace(without, leaf, (kept) => ({
    id: `${id}-split`,
    dir: zone === "left" || zone === "right" ? "row" : "column",
    ratio: 0.5,
    first: before ? fresh : kept,
    second: before ? kept : fresh,
  }));
}

/** Sets the share of one split. */
export function setRatio(node: PaneNode, split: string, ratio: number): PaneNode {
  return replace(node, split, (found) => ({
    ...(found as PaneSplit),
    ratio: Math.min(1 - MIN_RATIO, Math.max(MIN_RATIO, ratio)),
  }));
}

/** Keeps only the listed tabs, dropping panes that end up empty. */
export function keepTabs(node: PaneNode, keep: ReadonlySet<string>): PaneNode {
  return leaves(node)
    .flatMap((leaf) => leaf.tabs)
    .filter((tab) => !keep.has(tab))
    .reduce(removeTab, node);
}

/**
 * @description The pane beside the one of a tab
 * @summary The nearest ancestor split side by side (`row`) decides: from its second child, the last
 * pane of the first; from its first, the first pane of the second. A pane below is not beside.
 * @param {PaneNode} node - panel tree.
 * @param {string} tab - tab id.
 * @returns {PaneLeaf | undefined} the pane beside, or `undefined` when there is none.
 */
export function besideOf(node: PaneNode, tab: string): PaneLeaf | undefined {
  if (!isSplit(node)) return undefined;
  const inFirst = !!leafOf(node.first, tab);
  const own = inFirst ? node.first : node.second;
  if (!leafOf(own, tab)) return undefined;
  const nearer = besideOf(own, tab);
  if (nearer || node.dir !== "row") return nearer;
  return inFirst ? leaves(node.second)[0] : leaves(node.first).at(-1);
}

/** The first pane under a horizontal split, if the panel has one. */
export function lowerPane(node: PaneNode): PaneLeaf | undefined {
  if (!isSplit(node)) return undefined;
  if (node.dir === "column") return leaves(node.second)[0];
  return lowerPane(node.first) ?? lowerPane(node.second);
}

/** The rectangle of every pane and divider. */
export function geometry(
  node: PaneNode,
  rect: PaneRect = { x: 0, y: 0, w: 1, h: 1 }
): {
  panes: { leaf: PaneLeaf; rect: PaneRect }[];
  dividers: { split: PaneSplit; rect: PaneRect }[];
} {
  if (!isSplit(node)) return { panes: [{ leaf: node, rect }], dividers: [] };
  const row = node.dir === "row";
  const first = row ? { ...rect, w: rect.w * node.ratio } : { ...rect, h: rect.h * node.ratio };
  const second = row
    ? { ...rect, x: rect.x + first.w, w: rect.w - first.w }
    : { ...rect, y: rect.y + first.h, h: rect.h - first.h };
  const a = geometry(node.first, first);
  const b = geometry(node.second, second);
  return {
    panes: [...a.panes, ...b.panes],
    dividers: [{ split: node, rect }, ...a.dividers, ...b.dividers],
  };
}

/** The zone under a point of a pane: the outer quarters split it. */
export function zoneAt(x: number, y: number, box: { width: number; height: number }): DropZone {
  const h = box.width ? x / box.width : 0.5;
  const v = box.height ? y / box.height : 0.5;
  if (h < 0.25) return "left";
  if (h > 0.75) return "right";
  if (v < 0.25) return "up";
  if (v > 0.75) return "down";
  return "center";
}
