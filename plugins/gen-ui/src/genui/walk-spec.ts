import type { GenuiNode, GenuiSpec, GenuiWhen } from './spec.js'
import { GENUI_LIMITS } from './runtime/index.js'
import { isTableDetailReachable, tableRowsForDetails } from './table-details.js'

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
 * @param {function(GenuiNode, string, readonly AncestorCondition[]): void} visitor
 * Called for each node with its path and ancestor conditions.
 * @returns {void}
 * @function
 * @memberOf module:harness-genui
 */
export function walkGenuiNodes(spec: GenuiSpec, visitor: (node: GenuiNode, path: string, ancestorConditions: readonly AncestorCondition[]) => void): void {
  const walk = (nodes: GenuiNode[], path: string, depth: number, ancestorConditions: readonly AncestorCondition[]): void => {
    if (depth > GENUI_LIMITS.maxDepth) return
    nodes.forEach((node, index) => visit(node, `${path}[${index}]`, depth, ancestorConditions))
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
        walk(node.items.slice(0, GENUI_LIMITS.maxCarouselItems), `${at}.items`, depth + 1, childConditions)
        break
      case 'tabs':
        node.tabs.forEach((tab, tabIndex) => walk(tab.items, `${at}.tabs[${tabIndex}].items`, depth + 1, childConditions))
        break
      case 'accordion':
        node.items.forEach((item, itemIndex) => walk(item.items, `${at}.items[${itemIndex}].items`, depth + 1, childConditions))
        break
      case 'list':
        node.items.forEach((item, itemIndex) => {
          if (item !== null && typeof item === 'object' && 'type' in item) visit(item, `${at}.items[${itemIndex}]`, depth + 1, childConditions)
        })
        break
      case 'table':
        node.details?.slice(0, tableRowsForDetails(node).length).forEach((detail, rowIndex) => {
          if (detail !== null && isTableDetailReachable(node, rowIndex)) {
            walk(detail, `${at}.details[${rowIndex}]`, depth + 1, childConditions)
          }
        })
        break
    }
  }
  walk(spec.items, 'items', 0, [])
}
