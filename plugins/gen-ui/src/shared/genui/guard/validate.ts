import type { GenuiSpec } from "../spec";
import { isComponentRoot, wrapSingleComponentRoot } from "../spec";
import { GENUI_SPEC_SCHEMA } from "../runtime/schema";
import { normalizeGenuiSpec } from "../runtime/normalize";
import { GENUI_LIMITS } from "../runtime/limits";
import { analyzeSubmissionRegistry } from "../submission-registry";
import { walkGenuiNodes } from "../walk-spec";
import { obj } from "../runtime/value-utils";
import { buildComputedGraph, getComputedInputIds, getDuplicateComputedInputIds } from "../computed";
import { SAFE_MATH_LIMITS } from "../safe-math";
import type { GenuiValidation, GenuiValidationOptions } from "./interfaces";
import { validateSchemaFieldKinds, validateNestedRecordSchemas } from "./fields";
import { isValidComputedLocale } from "./repair-computed";
import { repairCanonicalGenuiSpec } from "./repair-node";
import { validateComputedReferences, validateNode } from "./validate-node";

export function deferPanelReferences(spec: GenuiSpec, options: GenuiValidationOptions): boolean {
  return options.panelOperation === 'append'
    || (options.deferPanelReferences === true && spec.panel === true && spec.append === true)
}

/**
 * 检查字段显隐条件之间的循环引用。
 *
 * @param spec - 修复后的 GenUI 文档。
 * @returns 循环依赖错误列表。
 */
function validateWhenDependencyCycles(spec: GenuiSpec): string[] {
  // 共享 submission registry 决定字段身份：新增的可提交控件自动参与循环检查。
  const registry = analyzeSubmissionRegistry(spec).registry
  const dependencies = new Map<string, Array<{ field: string; path: string }>>()
  walkGenuiNodes(spec, (node, path, ancestorConditions) => {
    const fieldId = 'id' in node && typeof node.id === 'string'
      && registry.members.get(node.id)?.kind === 'field' ? node.id : undefined
    const group = node.type === 'radio' || node.type === 'checkbox' || node.type === 'choices' ? node.group : undefined
    const key = fieldId ?? group
    if (key === undefined) return
    const edges = dependencies.get(key) ?? []
    for (const ancestor of ancestorConditions) edges.push({ field: ancestor.condition.field, path: ancestor.path })
    if (node.when !== undefined) {
      edges.push({ field: node.when.field, path: `${path}.when.field` })
    }
    dependencies.set(key, edges)
  })
  const errors: string[] = []
  const visited = new Set<string>()
  const active = new Set<string>()
  const visit = (key: string): void => {
    if (visited.has(key)) return
    active.add(key)
    for (const edge of dependencies.get(key) ?? []) {
      if (active.has(edge.field)) {
        errors.push(`${edge.path}: circular visibility dependency involving '${edge.field}'`)
        continue
      }
      visit(edge.field)
    }
    active.delete(key)
    visited.add(key)
  }
  dependencies.forEach((_edges, key) => visit(key))
  return errors
}

/**
 * 检查 GenUI 文档的白名单和限制，并收集可读的错误信息，不会修改文档。
 *
 * @param value - 未经过别名转换的 GenUI 文档。
 * @returns 完整结构与字段校验结果。
 */
export function validateCanonicalGenuiSpec(value: unknown, options: GenuiValidationOptions = {}): GenuiValidation {
  const errors: string[] = []
  const v = obj(value)
  if (v === undefined) return { ok: false, errors: ['spec root must be an object'] }
  // Single-component root: validate through the wrapped form so the tool
  // agrees with the renderer about what is a valid fence body.
  if (isComponentRoot(value)) {
    const wrapped = wrapSingleComponentRoot(value)
    if (wrapped !== null) return validateCanonicalGenuiSpec(wrapped, options)
    return { ok: false, errors: ['spec.items must be an array'] }
  }
  if (!Array.isArray(v.items)) return { ok: false, errors: ['spec.items must be an array'] }
  validateSchemaFieldKinds(v, 'spec', GENUI_SPEC_SCHEMA, errors, ['items'])
  validateNestedRecordSchemas(v, 'spec', GENUI_SPEC_SCHEMA, errors)
  if (Array.isArray(v.computed)) {
    if (v.computed.length > GENUI_LIMITS.maxComputedFields) {
      errors.push(`spec.computed exceeds ${GENUI_LIMITS.maxComputedFields} fields`)
    }
    for (const [index, entry] of v.computed.slice(0, GENUI_LIMITS.maxComputedFields).entries()) {
      const formula = obj(entry)
      if (formula === undefined) continue
      const at = `spec.computed[${index}]`
      if (typeof formula.id === 'string' && !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(formula.id)) {
        errors.push(`${at}.id must be a field name of at most 64 characters`)
      }
      if (typeof formula.expr === 'string' && formula.expr.length > SAFE_MATH_LIMITS.maxExpressionLength) {
        errors.push(`${at}.expr exceeds ${SAFE_MATH_LIMITS.maxExpressionLength} characters`)
      }
      const format = obj(formula.format)
      if (format !== undefined) {
        const style = format.style
        if (style !== undefined && !['decimal', 'currency', 'percent'].includes(String(style))) {
          errors.push(`${at}.format.style must be decimal, currency, or percent`)
        }
        if (style === 'currency' && (typeof format.currency !== 'string' || !/^[A-Z]{3}$/.test(format.currency))) {
          errors.push(`${at}.format.currency must be a three-letter uppercase currency code`)
        }
        if (format.locale !== undefined && (typeof format.locale !== 'string' || !isValidComputedLocale(format.locale))) {
          errors.push(`${at}.format.locale is invalid`)
        }
        for (const field of ['minimumFractionDigits', 'maximumFractionDigits']) {
          const value = format[field]
          if (value !== undefined && (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 12)) {
            errors.push(`${at}.format.${field} must be an integer from 0 to 12`)
          }
        }
        if (typeof format.minimumFractionDigits === 'number' && typeof format.maximumFractionDigits === 'number'
          && format.minimumFractionDigits > format.maximumFractionDigits) {
          errors.push(`${at}.format.minimumFractionDigits cannot exceed maximumFractionDigits`)
        }
      }
    }
  }
  const repaired = repairCanonicalGenuiSpec(v)
  if (repaired !== null) {
    errors.push(...validateWhenDependencyCycles(repaired))
    // 追加项是增量；等较早的字段与公式可用后，再由面板顺序合并流程检查外部引用。
    const append = deferPanelReferences(repaired, options)
    const graph = buildComputedGraph(repaired.computed ?? [], getComputedInputIds(repaired), new Set(), append)
    for (const [id, error] of Object.entries(graph.errors)) errors.push(`spec.computed.${id}: ${error}`)
    validateComputedReferences(repaired.title, repaired.items, new Set((repaired.computed ?? []).map(field => field.id)), errors, append)
  }
  let count = 0
  let capped = false
  const walk = (list: unknown, depth: number, path: string): void => {
    if (capped) return
    if (!Array.isArray(list)) {
      errors.push(`${path} must be an array`)
      return
    }
    for (let i = 0; i < list.length; i++) {
      if (capped || count >= GENUI_LIMITS.maxNodes) {
        if (!capped) {
          errors.push(`spec exceeds ${GENUI_LIMITS.maxNodes} nodes; tail elided`)
          capped = true
        }
        return
      }
      count += 1
      const at = `${path}[${i}]`
      validateNode(list[i], depth, at, errors, walk)
    }
  }
  walk(v.items, 0, 'items')
  // Submission membership follows the rendered tree: policy-elided fields
  // cannot conflict with visible fields or require unavailable groups.
  if (errors.length === 0 && repaired !== null) errors.push(...analyzeSubmissionRegistry(repaired,
    deferPanelReferences(repaired, options)).diagnostics)
  if (repaired !== null) {
    for (const id of getDuplicateComputedInputIds(repaired)) {
      errors.push(`spec.items contains duplicate input field ID '${id}'`)
    }
  }
  const uniqueErrors = [...new Set(errors)]
  return { ok: uniqueErrors.length === 0, errors: uniqueErrors }
}

/**
 * Validate a raw GenUI value after deterministic alias normalization.
 *
 * Validation therefore only sees canonical fields; repairable aliases do not
 * produce false required-field errors. Structural and semantic defects remain
 * errors, while native unknown fields are exposed by the warning diagnostics
 * returned from `processGenuiSpec`.
 *
 * @param value - Raw GenUI spec or bare component.
 * @returns Validation result with human-readable errors.
 */
export function validateGenuiSpec(value: unknown): GenuiValidation {
  return validateCanonicalGenuiSpec(normalizeGenuiSpec(value).value)
}
