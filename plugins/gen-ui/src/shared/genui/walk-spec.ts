import type { GenuiNode, GenuiSpec, GenuiWhen } from './spec'
import { GENUI_LIMITS } from './runtime/index'
import { isTableDetailReachable, tableRowsForDetails } from './table-details'

/**
 * @description Read a member of a spec that should be a list
 * @summary A spec may come as written, so a member declared as a list can be anything.
 * @param {unknown} value The member.
 * @returns {Array<Object>} The object entries of the list, each at its own index; none when it is no list.
 * @function
 * @memberOf module:harness-genui
 */
export function entriesOf<Entry>(value: unknown): Entry[] {
  const list: unknown[] = Array.isArray(value) ? value : []
  // `forEach` and `map` keep the positions of the list and skip the holes `filter` would close up.
  const out: Entry[] = new Array(list.length)
  list.forEach((entry, index) => {
    if (entry !== null && typeof entry === 'object') out[index] = entry as Entry
  })
  return out
}

interface AncestorCondition {
  condition: GenuiWhen
  path: string
}

/**
 * @description Walk every reachable node in a GenUI spec
 * @summary Visits nodes depth-first with a stable JSON-ish path and the chain
 * of ancestor `when` conditions that guard the node. Traversal respects
 * {@link GENUI_LIMITS.maxDepth}, caps carousel children, and only descends into
 * table detail rows that can actually be reached, so a visitor never sees
 * nodes the renderer cannot display. Used by the guard, computed graph,
 * submission registry, and condition collection.
 * @param {GenuiSpec} spec The spec to walk.
 * @param {function} visitor
 * Called for each node with its path and ancestor conditions.
 * @returns {void}
 * @function
 * @memberOf module:harness-genui
 */
export function walkGenuiNodes(spec: GenuiSpec, visitor: (node: GenuiNode, path: string, ancestorConditions: readonly AncestorCondition[]) => void): void {
  const walk = (nodes: GenuiNode[], path: string, depth: number, ancestorConditions: readonly AncestorCondition[]): void => {
    if (depth > GENUI_LIMITS.maxDepth) return
    entriesOf<GenuiNode>(nodes).forEach((node, index) => visit(node, `${path}[${index}]`, depth, ancestorConditions))
  }
  const visit = (node: GenuiNode, at: string, depth: number, ancestorConditions: readonly AncestorCondition[]): void => {
    if (depth > GENUI_LIMITS.maxDepth) return
    visitor(node, at, ancestorConditions)
    if (depth >= GENUI_LIMITS.maxDepth) return
    const childConditions = node.when === undefined ? ancestorConditions : [...ancestorConditions, { condition: node.when, path: `${at}.when.field` }]
    switch (node.type) {
      case 'row':
      case 'col':
      case 'grid':
      case 'card':
        walk(node.items, `${at}.items`, depth + 1, childConditions)
        break
      case 'carousel':
        walk(entriesOf<GenuiNode>(node.items).slice(0, GENUI_LIMITS.maxCarouselItems), `${at}.items`, depth + 1, childConditions)
        break
      case 'tabs':
        entriesOf<{ items: GenuiNode[] }>(node.tabs).forEach((tab, tabIndex) => walk(tab.items, `${at}.tabs[${tabIndex}].items`, depth + 1, childConditions))
        break
      case 'accordion':
        entriesOf<{ items: GenuiNode[] }>(node.items).forEach((item, itemIndex) => walk(item.items, `${at}.items[${itemIndex}].items`, depth + 1, childConditions))
        break
      case 'list':
        entriesOf<object>(node.items).forEach((item, itemIndex) => {
          if ('type' in item) visit(item as GenuiNode, `${at}.items[${itemIndex}]`, depth + 1, childConditions)
        })
        break
      case 'table':
        // `walk` reads nothing from a row detail that is no list.
        entriesOf<GenuiNode[]>(node.details).slice(0, tableRowsForDetails(node).length).forEach((detail, rowIndex) => {
          if (isTableDetailReachable(node, rowIndex)) {
            walk(detail, `${at}.details[${rowIndex}]`, depth + 1, childConditions)
          }
        })
        break
    }
  }
  walk(spec.items, 'items', 0, [])
}
