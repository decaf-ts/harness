import { isComponentRoot } from "../spec";
import { GENUI_LIMITS } from "../runtime/limits";
import { isTableDetailReachable, tableRowsForDetails } from "../table-details";
import { obj } from "../runtime/value-utils";
import { GENUI_NODE_TYPES } from "./constants";
import { isRepairableListItem } from "./repair-node";
import { validateChartNode } from "./validate-node";

/* ---------------- validation ---------------- */

/**
 * Count the nodes of a spec tree (every item, descending into tabs /
 * accordion / file-tree / list containers — the same descent
 * `validateGenuiSpec` walks). Shared by the panel fold (node-budget gate)
 * and validation, so the panel never runs a second, divergent traversal.
 * `cap` bounds the walk for hostile inputs; the panel passes
 * `PANEL_LIMITS.maxNodes + 1` to detect overflow without counting the whole
 * tree.
 */
export function countGenuiNodes(value: unknown, cap = Number.POSITIVE_INFINITY): number {
  let count = 0
  const walk = (list: unknown): void => {
    if (!Array.isArray(list)) return
    for (const item of list) {
      if (count >= cap) return
      count += 1
      const v = obj(item)
      if (v === undefined) continue
      if (v.type === 'tabs' && Array.isArray(v.tabs)) {
        for (const t of v.tabs) {
          if (count >= cap) return
          const to = obj(t)
          if (to !== undefined) walk(to.items)
        }
      } else if (v.type === 'accordion' && Array.isArray(v.items)) {
        for (const it of v.items) {
          if (count >= cap) return
          const io = obj(it)
          if (io !== undefined) walk(io.items)
        }
      } else if ((v.type === 'row' || v.type === 'col' || v.type === 'grid' || v.type === 'card' || v.type === 'carousel') && Array.isArray(v.items)) {
        // Layout containers hold real children; skipping them undercounted
        // the tree and hid silent drops from validate_decaf_ui (issue #42).
        walk(v.items)
      } else if (v.type === 'file-tree') {
        // file-tree.items are data records, not GenUI children.
      } else if (v.type === 'list' && Array.isArray(v.items)) {
        // Typed list children are nodes too (repair charges them against the
        // budget); strings and {title,desc} shapes are skipped.
        for (const li of v.items) {
          if (count >= cap) return
          const lo = obj(li)
          if (lo !== undefined && typeof lo.type === 'string') walk([lo])
        }
      } else if (v.type === 'table' && Array.isArray(v.details)) {
        const rowCount = tableRowsForDetails(v).length
        for (let rowIndex = 0; rowIndex < Math.min(v.details.length, rowCount); rowIndex++) {
          if (count >= cap) return
          const detail = v.details[rowIndex]
          if (Array.isArray(detail) && isTableDetailReachable(v, rowIndex)) walk(detail)
        }
      }
    }
  }
  const root = obj(value)
  walk(root === undefined ? [] : root.items)
  return count
}

/**
 * Visit and count declared nodes in a raw spec tree: objects whose `type` is a
 * white-listed string, descending the same containers `countGenuiNodes`
 * walks. Callers can inspect field semantics or compare the count with the
 * repaired tree without maintaining another traversal.
 *
 * With `familyCaps` (default) the traversal applies the same per-family
 * policy caps repair enforces (tabs ≤ maxTabs, accordion items ≤
 * maxAccordionItems, carousel items ≤ maxCarouselItems): nodes beyond a cap are policy-truncated, not defects,
 * so the declared-vs-rendered ledger must not count them as vanished (#298).
 */
export function visitDeclaredGenuiNodes(
  value: unknown,
  cap: number,
  visit: (node: Record<string, unknown>, at: string) => void,
  options: { familyCaps?: boolean; carouselCaps?: boolean } = {},
): number {
  const familyCaps = options.familyCaps !== false
  const carouselCaps = options.carouselCaps ?? familyCaps
  let count = 0
  const declared = (candidate: unknown): boolean => {
    const o = obj(candidate)
    return o !== undefined && typeof o.type === 'string' && GENUI_NODE_TYPES.has(o.type)
  }
  function walk(list: unknown, path: string, depth: number): void {
    if (!Array.isArray(list)) return
    for (let index = 0; index < list.length; index++) {
      walkNode(list[index], `${path}[${index}]`, depth)
      if (count >= cap) return
    }
  }
  function walkNode(item: unknown, at: string, depth: number): void {
    if (count >= cap || !declared(item)) return
    const v = obj(item)
    if (v === undefined) return
    count += 1
    visit(v, at)
    if (v.type === 'tabs' && Array.isArray(v.tabs)) {
      const tabCount = familyCaps ? Math.min(v.tabs.length, GENUI_LIMITS.maxTabs) : v.tabs.length
      for (let tab = 0; tab < tabCount; tab++) {
        walkItemsOf(v.tabs[tab], `${at}.tabs[${tab}]`, depth + 1)
      }
    } else if (v.type === 'accordion' && Array.isArray(v.items)) {
      const rowCount = familyCaps ? Math.min(v.items.length, GENUI_LIMITS.maxAccordionItems) : v.items.length
      for (let row = 0; row < rowCount; row++) {
        walkItemsOf(v.items[row], `${at}.items[${row}]`, depth + 1)
      }
    } else if ((v.type === 'row' || v.type === 'col' || v.type === 'grid' || v.type === 'card' || v.type === 'carousel') && Array.isArray(v.items)) {
      const items = v.type === 'carousel' && carouselCaps ? v.items.slice(0, GENUI_LIMITS.maxCarouselItems) : v.items
      walk(items, `${at}.items`, depth + 1)
    } else if (v.type === 'list' && Array.isArray(v.items)) {
      let keptItems = 0
      for (let row = 0; row < v.items.length; row++) {
        const item = v.items[row]
        if (!isRepairableListItem(item, depth + 1)) continue
        if (keptItems >= GENUI_LIMITS.maxListItems) break
        keptItems += 1
        walkNode(item, `${at}.items[${row}]`, depth + 1)
      }
    } else if (v.type === 'table' && Array.isArray(v.details)) {
      const rowCount = tableRowsForDetails(v).length
      for (let row = 0; row < Math.min(v.details.length, rowCount); row++) {
        if (Array.isArray(v.details[row]) && isTableDetailReachable(v, row)) walk(v.details[row], `${at}.details[${row}]`, depth + 1)
      }
    }
  }
  function walkItemsOf(holder: unknown, path: string, depth: number): void {
    const o = obj(holder)
    if (o === undefined) return
    const items = o.items !== undefined ? o.items : o.content
    if (Array.isArray(items)) walk(items, `${path}.items`, depth)
    else walkNode(items, `${path}.items`, depth)
  }
  const root = obj(value)
  if (root === undefined) return count
  // Component root: the root itself is the declared node, whether or not it
  // carries an `items` data array (issue #172).
  if (isComponentRoot(root) && declared(value)) walkNode(value, 'spec', 0)
  else walk(root.items, 'items', 0)
  return count
}

/**
 * Count white-listed nodes declared by a raw spec before repair drops invalid entries.
 * @param value - raw GenUI spec.
 * @param cap - traversal ceiling.
 * @param options - `familyCaps: false` counts beyond per-family policy caps; `carouselCaps: true` keeps the carousel item cap.
 * @returns declared node count up to the ceiling.
 */
export function countDeclaredGenuiNodes(value: unknown, cap = Number.POSITIVE_INFINITY, options: { familyCaps?: boolean; carouselCaps?: boolean } = {}): number {
  return visitDeclaredGenuiNodes(value, cap, () => {}, options)
}

/** Count native nodes that survived repair, excluding opaque custom nodes. */
export function countRenderedNativeGenuiNodes(value: unknown, cap = Number.POSITIVE_INFINITY): number {
  return countDeclaredGenuiNodes(value, cap)
}

/**
 * Return field-level chart errors without changing other repairable component families.
 * @param value - raw GenUI spec.
 * @returns chart semantic errors in tree order.
 */
export function validateGenuiChartSemantics(value: unknown): string[] {
  const errors: string[] = []
  visitDeclaredGenuiNodes(value, GENUI_LIMITS.maxNodes + 1, (node, at) => {
    if (node.type !== 'chart') return
    validateChartNode(node, at, errors)
  })
  return errors
}
