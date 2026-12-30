/**
 * @description Conditional visibility for GenUI nodes
 * @summary A node carrying `when` renders only while the condition holds. The condition
 * reads the block's own field/answer state, so a decision tree reacts instantly
 * with no model round trip:
 *
 *     { "type": "select", "id": "entity", "options": ["公司", "个人"] }
 *     { "type": "input", "id": "taxId", "label": "税号",
 *       "when": { "field": "entity", "op": "eq", "value": "公司" } }
 *
 * Two rules make this safe rather than merely visual:
 *
 * 1. A hidden node is not rendered, so the reader never sees a stale control.
 * 2. `collectHiddenKeys` lists the field ids/groups under a false condition, and
 *    the sibling `submit` filters them out of its payload and its required set.
 *    A hidden field must never submit a value the reader cannot see, and it must
 *    never block submission by looking unanswered.
 *
 * Without block state (export, panel, embedded renderer with no provider) the
 * condition cannot be evaluated: nodes stay VISIBLE. Hiding content on missing
 * state would silently drop a whole branch of an exported document.
 *
 * @memberOf module:harness-genui
 */
import type { GenuiNode, GenuiWhen, GenuiSpec } from './spec'
import { isTableDetailReachable, tableRowsForDetails } from './table-details'
import { entriesOf, walkGenuiNodes } from './walk-spec'
import { GENUI_LIMITS } from './runtime/index'

/**
 * @description The slice of block state a condition can read
 * @summary Lookup precedence is answers, then multi-answers, then fields.
 * @typedef {Object} GenuiConditionState
 * @property {Record<string, string>} fields Field id to raw value.
 * @property {Record<string, string>} answers Group id to the chosen label.
 * @property {Record<string, string[]>} multiAnswers Group id to chosen labels.
 * @property {Set<string>} [conditionHidden] Keys already hidden, read as unset.
 * @memberOf module:harness-genui
 */
export interface GenuiConditionState {
  fields: Readonly<Record<string, string>>
  answers: Readonly<Record<string, string>>
  multiAnswers: Readonly<Record<string, string[]>>
  conditionHidden?: ReadonlySet<string>
}

/** Current value of a referenced field, or undefined when nothing set it. */
function readValue(field: string, state: GenuiConditionState): unknown {
  if (state.conditionHidden?.has(field)) return undefined
  if (Object.hasOwn(state.answers, field)) return state.answers[field]
  if (Object.hasOwn(state.multiAnswers, field)) return state.multiAnswers[field]
  if (Object.hasOwn(state.fields, field)) return state.fields[field]
  return undefined
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

/**
 * @description Evaluate one condition against block state
 * @summary Comparison is string-based for equality and membership (so numeric
 * input values match string literals), numeric for the ordering operators, and
 * type-aware for `empty`/`not-empty`/`checked`. An unknown operator returns
 * `true`, so an unrecognized predicate never hides content.
 * @param {GenuiWhen} when The condition carried by a node.
 * @param {GenuiConditionState} state Current field/answer state.
 * @returns {boolean} `true` when the condition holds.
 * @function
 * @memberOf module:harness-genui
 */
export function evaluateWhen(when: GenuiWhen, state: GenuiConditionState): boolean {
  const current = readValue(when.field, state)
  switch (when.op) {
    case 'eq':
      return String(current ?? '') === String(when.value ?? '')
    case 'neq':
      return String(current ?? '') !== String(when.value ?? '')
    case 'in':
      return Array.isArray(when.value) && when.value.map(String).includes(String(current ?? ''))
    case 'not-in':
      return !Array.isArray(when.value) || !when.value.map(String).includes(String(current ?? ''))
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const left = asNumber(current)
      const right = asNumber(when.value)
      if (left === undefined || right === undefined) return false
      if (when.op === 'gt') return left > right
      if (when.op === 'gte') return left >= right
      if (when.op === 'lt') return left < right
      return left <= right
    }
    case 'empty':
      if (Array.isArray(current)) return current.length === 0
      return current === undefined || current === null || String(current).trim() === ''
    case 'not-empty':
      if (Array.isArray(current)) return current.length > 0
      return current !== undefined && current !== null && String(current).trim() !== ''
    case 'checked':
      if (Array.isArray(current)) return current.length > 0
      return current === true || current === 'true' || current === 'on'
    default:
      return true
  }
}

/**
 * @description Decide whether a node should be rendered
 * @param {GenuiNode} node The node to test.
 * @param {GenuiConditionState} state Current field and answer values.
 * @returns {boolean} `true` when the node has no `when` or its condition holds.
 * @function
 * @memberOf module:harness-genui
 */
export function isNodeVisible(node: { when?: GenuiWhen }, state: GenuiConditionState): boolean {
  return node.when === undefined || evaluateWhen(node.when, state)
}

/**
 * @description Decide whether a node should be interactive
 * @param {GenuiNode} node The node to test.
 * @param {GenuiConditionState} state Current field and answer values.
 * @returns {boolean} `true` when the node has no `enableWhen` or its condition holds.
 * @function
 * @memberOf module:harness-genui
 */
export function isNodeEnabled(node: { enableWhen?: GenuiWhen }, state: GenuiConditionState): boolean {
  return node.enableWhen === undefined || evaluateWhen(node.enableWhen, state)
}

/** A node that can carry an identity a submit collects by. */
interface ConditionNode {
  type?: unknown
  id?: unknown
  group?: unknown
  items?: unknown
  when?: unknown
}

/**
 * @description Collect field ids and answer groups hidden by a false condition
 * @summary Repeats collection until the hidden set stabilizes (a hidden
 * condition can itself reveal/anchor another), bounded by
 * {@link GENUI_LIMITS.maxNodes}, and returns a conservative superset when it
 * cannot converge. This is what keeps hidden fields out of submission payloads
 * and required sets.
 * @param {unknown} items Root node list.
 * @param {GenuiConditionState} state Current field/answer state.
 * @returns {ReadonlySet<string>} Keys whose visible controls are not on screen.
 * @function
 * @memberOf module:harness-genui
 */
export function collectHiddenKeys(items: unknown, state: GenuiConditionState): ReadonlySet<string> {
  if (!Array.isArray(items)) return new Set(state.conditionHidden ?? [])

  const ownKey = (node: ConditionNode): string | undefined => {
    const id = typeof node.id === 'string' ? node.id : undefined
    if (id !== undefined) return id
    return typeof node.group === 'string' ? node.group : undefined
  }

  const collectPass = (conditionHidden: ReadonlySet<string>): Set<string> => {
    const found = new Set<string>()
    const passState = { ...state, conditionHidden }
    const walk = (nodes: GenuiNode[], depth: number): void => {
      if (depth > GENUI_LIMITS.maxDepth) return
      entriesOf<GenuiNode>(nodes).forEach(node => {
        const visible = node.when === undefined || evaluateWhen(node.when, passState)
        if (!visible) {
          const key = ownKey(node)
          if (key !== undefined) found.add(key)
          // A found container hides every real GenUI field beneath it.
          collectKeys(node, found)
          return
        }
        if (depth >= GENUI_LIMITS.maxDepth) return
        switch (node.type) {
          case 'row':
          case 'col':
          case 'grid':
          case 'card':
            walk(node.items, depth + 1)
            break
          case 'carousel':
            walk(entriesOf<GenuiNode>(node.items).slice(0, GENUI_LIMITS.maxCarouselItems), depth + 1)
            break
          case 'tabs':
            entriesOf<{ items: GenuiNode[] }>(node.tabs).forEach(tab => walk(tab.items, depth + 1))
            break
          case 'accordion':
            entriesOf<{ items: GenuiNode[] }>(node.items).forEach(item => walk(item.items, depth + 1))
            break
          case 'list':
            entriesOf<object>(node.items).forEach(item => {
              if ('type' in item) walk([item as GenuiNode], depth + 1)
            })
            break
          case 'table':
            entriesOf<GenuiNode[]>(node.details).slice(0, tableRowsForDetails(node).length).forEach((detail, rowIndex) => {
              if (isTableDetailReachable(node, rowIndex)) walk(detail, depth + 1)
            })
            break
        }
      })
    }

    walk(items as GenuiNode[], 0)
    return found
  }

  const seed = new Set(state.conditionHidden ?? [])
  let hidden = new Set(seed)
  const seen = new Set<string>()
  const conservativeHidden = new Set(seed)
  // Guard 层会拒绝循环依赖。直接调用渲染器时，采用保守的隐藏结果，
  // 保证非法条件不会使整条消息抛出异常，也不会提交循环中的旧字段值。
  for (let pass = 0; pass <= GENUI_LIMITS.maxNodes; pass += 1) {
    const signature = JSON.stringify([...hidden].sort())
    if (seen.has(signature)) return conservativeHidden
    seen.add(signature)
    const next = new Set([...seed, ...collectPass(hidden)])
    if (next.size === hidden.size && [...next].every(key => hidden.has(key))) return next
    for (const key of next) conservativeHidden.add(key)
    hidden = next
  }
  return conservativeHidden
}

/** Add only real GenUI field ids/groups, keeping diagram-internal node ids out. */
function collectKeys(value: GenuiNode, into: Set<string>): void {
  walkGenuiNodes({ items: [value] } as GenuiSpec, node => {
    if ('id' in node && typeof node.id === 'string') into.add(node.id)
    if ('group' in node && typeof node.group === 'string') into.add(node.group)
  })
}
