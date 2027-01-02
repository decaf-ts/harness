import type { GenuiSpec } from "../spec";
import { isComponentRoot, wrapSingleComponentRoot } from "../spec";
import { normalizeGenuiSpec } from "../runtime/normalize";
import { diagnoseUnknownGenuiFields } from "../runtime/diagnostics";
import type { GenuiDiagnostic } from "../runtime/diagnostics";
import { GENUI_LIMITS } from "../runtime/limits";
import { analyzeSubmissionRegistry } from "../submission-registry";
import { tableRowsForDetails } from "../table-details";
import { num, obj } from "../runtime/value-utils";
import { PROGRESS_VALUE_ERROR } from "./constants";
import type { RepairCtx, GenuiValidationOptions, GenuiProcessResult } from "./interfaces";
import { repairCanonicalGenuiSpec } from "./repair-node";
import { countGenuiNodes, visitDeclaredGenuiNodes, countDeclaredGenuiNodes, countRenderedNativeGenuiNodes } from "./count";
import { deferPanelReferences, validateCanonicalGenuiSpec } from "./validate";

/**
 * Run the shared canonical GenUI pipeline.
 *
 * The pipeline normalizes aliases, applies the existing deterministic repair
 * and security filters, validates the canonical input, and reports native
 * declarations that disappeared during repair. Unsupported types are errors.
 *
 * @param value - Raw GenUI spec or bare component.
 * @returns Canonical input, repaired output, diagnostics, and node counts.
 */
export function processGenuiSpec(value: unknown, options: GenuiValidationOptions = {}): GenuiProcessResult {
  const normalized = normalizeGenuiSpec(value)
  const repairCtx: RepairCtx = {
    remaining: GENUI_LIMITS.maxNodes,
    truncatedTableRows: 0,
    truncatedListItems: 0,
    truncatedFileTreeItems: 0,
  }
  const repaired = repairCanonicalGenuiSpec(normalized.value, repairCtx)
  const validation = validateCanonicalGenuiSpec(normalized.value, options)
  // Policy-aware ledger (#298): nodes beyond a per-family cap (tabs ≤
  // maxTabs, accordion items ≤ maxAccordionItems, carousel items ≤
  // maxCarouselItems) are truncated BY DESIGN, so
  // they are not counted as "declared but vanished" — otherwise the fence
  // below would always degrade to a code block and the truncation in repair
  // could never take effect. The uncapped pass measures the truncation for
  // the teaching warning instead.
  const declaredNativeCount = countDeclaredGenuiNodes(normalized.value, GENUI_LIMITS.maxNodes + 1)
  const uncappedPolicyNodeCount = countDeclaredGenuiNodes(normalized.value, GENUI_LIMITS.maxNodes + 1, { familyCaps: false, carouselCaps: true })
  const renderedNativeCount = repaired === null ? 0 : countRenderedNativeGenuiNodes(repaired)
  const renderedTotalCount = repaired === null ? 0 : countGenuiNodes(repaired)
  const errors = [...validation.errors]
  if (repaired !== null && errors.length === 0) {
    errors.push(...analyzeSubmissionRegistry(repaired,
      deferPanelReferences(repaired, options)).diagnostics)
  }
  if (declaredNativeCount > renderedNativeCount) {
    errors.push(`repair dropped ${declaredNativeCount - renderedNativeCount} declared native node(s): declared ${declaredNativeCount}, rendered ${renderedNativeCount}`)
  }
  const warnings: GenuiDiagnostic[] = [...normalized.warnings, ...diagnoseUnknownGenuiFields(normalized.value)]
  let carouselItemOverflow = 0
  let imageGroupOverflow = 0
  visitDeclaredGenuiNodes(normalized.value, GENUI_LIMITS.maxNodes + 1, node => {
    if (node.type === 'carousel' && Array.isArray(node.items)) {
      carouselItemOverflow += Math.max(0, node.items.length - GENUI_LIMITS.maxCarouselItems)
    } else if (node.type === 'image-group' && Array.isArray(node.items)) {
      imageGroupOverflow += Math.max(0, node.items.length - GENUI_LIMITS.maxImageGroupItems)
    }
  })
  const truncationReasons: string[] = []
  if (uncappedPolicyNodeCount > declaredNativeCount) {
    truncationReasons.push(`${uncappedPolicyNodeCount - declaredNativeCount} 个声明节点超出 tabs ≤ ${GENUI_LIMITS.maxTabs} / accordion ≤ ${GENUI_LIMITS.maxAccordionItems} 的上限`)
  }
  if (carouselItemOverflow > 0) {
    truncationReasons.push(`${carouselItemOverflow} 个 carousel 项超出 carousel ≤ ${GENUI_LIMITS.maxCarouselItems} 的上限`)
  }
  if (imageGroupOverflow > 0) {
    truncationReasons.push(`${imageGroupOverflow} 张图片超出 image-group ≤ ${GENUI_LIMITS.maxImageGroupItems} 的上限`)
  }
  if (repairCtx.truncatedTableRows > 0) {
    truncationReasons.push(`${repairCtx.truncatedTableRows} 行超出 table.rows ≤ ${GENUI_LIMITS.maxTableRows} 的上限`)
  }
  if (repairCtx.truncatedListItems > 0) {
    truncationReasons.push(`${repairCtx.truncatedListItems} 项超出 list.items ≤ ${GENUI_LIMITS.maxListItems} 的上限`)
  }
  if (repairCtx.truncatedFileTreeItems > 0) {
    truncationReasons.push(`${repairCtx.truncatedFileTreeItems} 个节点超出 file-tree 每层 ≤ ${GENUI_LIMITS.maxListItems} 的上限`)
  }
  if (truncationReasons.length > 0) {
    warnings.push({
      kind: 'truncated',
      path: 'spec',
      message: `策略上限截断:${truncationReasons.join('；')},未渲染;策略限制包括 tabs ≤ ${GENUI_LIMITS.maxTabs} / accordion ≤ ${GENUI_LIMITS.maxAccordionItems} / carousel ≤ ${GENUI_LIMITS.maxCarouselItems} / image-group ≤ ${GENUI_LIMITS.maxImageGroupItems} / table.rows ≤ ${GENUI_LIMITS.maxTableRows} / list.items ≤ ${GENUI_LIMITS.maxListItems} / file-tree 每层 ≤ ${GENUI_LIMITS.maxListItems};围栏照常渲染,重发时可分为多个组件`,
    })
  }
  return {
    ...(options.deferPanelReferences === true ? { deferPanelReferences: true } : {}),
    value: normalized.value,
    normalized: normalized.value,
    repaired,
    spec: repaired,
    errors: [...new Set(errors)],
    warnings,
    // Compatibility fields retain their historical meanings: declaredCount
    // is native declarations, while renderedCount is the total rendered tree.
    declaredCount: declaredNativeCount,
    renderedCount: renderedTotalCount,
    declaredNativeCount,
    renderedNativeCount,
    renderedTotalCount,
  }
}

/** Return whether the only process errors describe an intentional budget tail cut. */
export function isIntentionalBudgetCut(processed: GenuiProcessResult): boolean {
  return processed.errors.length > 0
    && processed.errors.every(error => error.startsWith('spec exceeds ') || error.startsWith('repair dropped '))
    && processed.renderedNativeCount === GENUI_LIMITS.maxNodes
    && processed.declaredNativeCount === GENUI_LIMITS.maxNodes + 1
}

/** Decide whether a repaired spec is safe to expose to any GenUI renderer. */
export function isRenderableProcess(processed: GenuiProcessResult): boolean {
  return processed.spec !== null && (processed.errors.length === 0 || isIntentionalBudgetCut(processed))
}

/* ---------------- partial fence rendering (issue #186) ---------------- */

/** Longest node or aligned table-detail slot path a validation error points at. */
const DECLARED_NODE_PATH_RE = /^(items\[\d+\](?:\.(?:items\[\d+\]|tabs\[\d+\]\.items\[\d+\]|details\[\d+\](?:\[\d+\])?))*)/

function errorNodePath(error: string): string | null {
  const match = DECLARED_NODE_PATH_RE.exec(error)
  return match === null ? null : match[1] ?? null
}

interface NodeSlot {
  array: unknown[]
  index: number
  /** Detail row slots align with table rows; pruning must not shift them. */
  preserveIndex: boolean
}

/** Where the node or table-detail slot at a validation path lives. */
function nodeSlotAt(root: Record<string, unknown>, path: string): NodeSlot | undefined {
  const steps = [...path.matchAll(/(?:^|\.)(items|tabs|details)\[(\d+)\]|\[(\d+)\]/g)]
  if (steps.length === 0 || steps[steps.length - 1]![1] === 'tabs') return undefined
  let current: unknown = root
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!
    // A detail child has a second index without a property: details[row][node].
    const list = step[1] === undefined ? current : obj(current)?.[step[1]]
    const index = Number(step[2] ?? step[3])
    if (!Array.isArray(list) || index >= list.length) return undefined
    if (i === steps.length - 1) return { array: list, index, preserveIndex: step[1] === 'details' }
    current = list[index]
    if (current === undefined) return undefined
  }
  return undefined
}

/** Deep-clone a JSON value for pruning; null when it cannot round-trip. */
function cloneJsonValue(value: unknown): Record<string, unknown> | null {
  try {
    return obj(JSON.parse(JSON.stringify(value))) ?? null
  } catch {
    return null
  }
}

/**
 * The node at `path` and the number it is held at, when the only error of that node is a `progress` value
 * past 0 or 100; `undefined` when the node has another error or no number.
 */
function heldProgress(
  errors: readonly string[],
  root: Record<string, unknown>,
  path: string
): { node: Record<string, unknown>; value: number } | undefined {
  const expected = `${path}: ${PROGRESS_VALUE_ERROR}`
  if (!errors.includes(expected) || errors.some((error) => errorNodePath(error) === path && error !== expected)) return undefined
  const slot = nodeSlotAt(root, path)
  const node = slot === undefined ? undefined : obj(slot.array[slot.index])
  const value = node === undefined ? undefined : num(node.value, 0, 100)
  return node === undefined || value === undefined ? undefined : { node, value }
}

/**
 * @description The errors of the `progress` nodes that are drawn at a limit instead of being dropped.
 * @param {GenuiProcessResult} processed - The result of the guard pipeline.
 * @return {string[]} Those entries of `processed.errors`; each names its node path and the accepted range.
 */
export function heldProgressErrors(processed: GenuiProcessResult): string[] {
  const root = obj(processed.value)
  if (root === undefined) return []
  const wrapped = obj(isComponentRoot(root) ? wrapSingleComponentRoot(root) : root)
  if (wrapped === undefined) return []
  return processed.errors.filter((error) => {
    const path = errorNodePath(error)
    return path !== null && error === `${path}: ${PROGRESS_VALUE_ERROR}` && heldProgress(processed.errors, wrapped, path) !== undefined
  })
}

/**
 * Best-effort repair for a spec whose strict validation failed: drop the
 * declared nodes the errors point at and re-run the whole pipeline once.
 *
 * The fence channels call this after the strict gate refuses, so ONE bad
 * component no longer degrades the whole fence to a code block — the
 * behaviour the capability map documents ("坏节点静默丢弃…不会拖垮界面") and
 * that validate_decaf_ui keeps diagnosing for the model. Bounded to a single
 * retry: a second failing pass is a genuinely pathological tree and keeps
 * today's full-fence fallback. Chart semantics stay protected the same way —
 * an undrawable chart is DROPPED here, never repaired into a blank canvas.
 * A `progress` whose number is past 0 or 100 is the exception to dropping: it
 * stays, held at the limit, while `processed.errors` still names it.
 */
export function partialRepairGenuiSpec(processed: GenuiProcessResult): GenuiSpec | null {
  if (isRenderableProcess(processed)) return processed.spec
  if (processed.spec === null) return null
  const root = obj(processed.value)
  if (root === undefined) return null
  const paths = new Set<string>()
  const overhangPaths = new Set<string>()
  for (const error of processed.errors) {
    if (error.startsWith('spec exceeds ')) continue
    const nodePath = errorNodePath(error)
    if (nodePath === null) continue
    if (error === `${nodePath}.details must not contain more entries than rows`) {
      overhangPaths.add(nodePath)
    } else paths.add(nodePath)
  }
  if (paths.size === 0 && overhangPaths.size === 0) return null
  // Validation wraps a bare component first. Prune the same shape so its
  // detail paths resolve even when the table is the only declared node.
  const pruned = cloneJsonValue(isComponentRoot(root) ? wrapSingleComponentRoot(root) : root)
  if (pruned === null) return null
  // A `progress` whose number is past a limit is drawn at that limit, not dropped. The error stays in
  // `processed`, so the agent is still told.
  for (const path of paths) {
    const held = heldProgress(processed.errors, pruned, path)
    if (held === undefined) continue
    held.node.value = held.value
    paths.delete(path)
  }
  // Resolve every slot BEFORE the first splice: each drop shifts the later
  // siblings of the same array, so a resolve-after-splice (deepest-first or
  // not) lands on the wrong row whenever two erroring nodes share a parent.
  // A resolved slot keeps its own array reference, so a parent drop cannot
  // invalidate an already-resolved child slot; per array, splicing
  // highest-index first keeps the remaining indexes valid (issue #190).
  const slots = [...paths]
    .map((path) => nodeSlotAt(pruned, path))
    .filter((slot): slot is NodeSlot => slot !== undefined)
  const overhangSlots = [...overhangPaths]
    .map((path) => nodeSlotAt(pruned, path))
    .filter((slot): slot is NodeSlot => slot !== undefined)
  // Extra details are unreachable. Mirror table repair's existing truncation
  // only for this exact diagnostic, then validate the whole candidate again.
  for (const { array, index } of overhangSlots) {
    const table = obj(array[index])
    if (table?.type === 'table' && Array.isArray(table.details)) {
      table.details.length = Math.min(table.details.length, tableRowsForDetails(table).length)
    }
  }
  const byArray = new Map<unknown[], number[]>()
  for (const { array, index, preserveIndex } of slots) {
    if (preserveIndex) {
      array[index] = null
      continue
    }
    const indexes = byArray.get(array)
    if (indexes === undefined) byArray.set(array, [index])
    else indexes.push(index)
  }
  for (const [array, indexes] of byArray) {
    indexes.sort((a, b) => b - a)
    for (const index of indexes) array.splice(index, 1)
  }
  const retry = processGenuiSpec(pruned, { deferPanelReferences: processed.deferPanelReferences === true })
  if (!isRenderableProcess(retry) || retry.renderedNativeCount === 0) return null
  return retry.spec
}
