import { GENUI_CHECKBOX_VALUE, GENUI_COMPUTED_CELL } from './spec'
import type { GenuiComputed, GenuiComputedCell, GenuiComputedFormat, GenuiNode, GenuiSpec } from './spec'
import { compileMathExprProgram, parseDecimalNumber } from './safe-math'
import { GENUI_LIMITS } from './runtime/index'
import { t } from './i18n/runtime'
import { walkGenuiNodes } from './walk-spec'

const COMPUTED_ID = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/
const COMPUTED_REFERENCE_PATTERN = /\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g
const COMPUTED_TEMPLATE_FIELDS: Record<string, ReadonlySet<string>> = {
  text: new Set(['content']),
  button: new Set(['label']),
  input: new Set(['label', 'placeholder']),
  select: new Set(['label']),
  checkbox: new Set(['label']),
  link: new Set(['label']),
  image: new Set(['alt', 'caption']),
  audio: new Set(['alt']),
  video: new Set(['alt']),
  svg: new Set(['title']),
  // Only the visual's caption is display text; the sandboxed `html` body is
  // never rewritten by computed interpolation.
  visual: new Set(['title']),
  badge: new Set(['label']),
  hero: new Set(['title', 'subtitle', 'value', 'label', 'delta']),
  stat: new Set(['label', 'value', 'delta']),
  progress: new Set(['label', 'valueLabel']),
  divider: new Set(['label']),
  arrow: new Set(['label']),
  icon: new Set(['label']),
  avatar: new Set(['name']),
  copy: new Set(['label']),
  breadcrumb: new Set(['items']),
  radio: new Set(['label', 'explanation']),
  card: new Set(['title', 'eyebrow']),
  list: new Set(['items']),
  table: new Set(['columns', 'rows']),
  blocks: new Set(['title', 'caption']),
  accordion: new Set(['items']),
  tabs: new Set(['tabs']),
  plot: new Set(['title']),
  diagram: new Set(['title']),
  scene3d: new Set(['title']),
  echart: new Set(['title']),
  callout: new Set(['title', 'content']),
  steps: new Set(['steps']),
  keyvalue: new Set(['pairs']),
  quiz: new Set(['question', 'explanation']),
  submit: new Set(['label']),
  switch: new Set(['label']),
  slider: new Set(['label']),
  textarea: new Set(['label', 'placeholder']),
  timeline: new Set(['items']),
}

/**
 * @description Whether a field of a node type is display text eligible for `$computed` interpolation
 * @param {unknown} type Node type.
 * @param {string} key Field key.
 * @returns {boolean} `true` when the field accepts computed substitution.
 * @function
 * @memberOf module:harness-genui
 */
export function isComputedTemplateField(type: unknown, key: string): boolean {
  return typeof type === 'string' && (COMPUTED_TEMPLATE_FIELDS[type]?.has(key) ?? false)
}

/**
 * @description Scope of template-field computed substitution
 * @typedef {boolean|"blocks-row"|"blocks-cell"} ComputedTemplateScope
 * @memberOf module:harness-genui
 */
export type ComputedTemplateScope = boolean | 'blocks-row' | 'blocks-cell'
/**
 * @description Scope for recognizing nested component nodes inside raw data
 * @typedef {boolean|"nested-items"} ComputedNodeScope
 * @memberOf module:harness-genui
 */
export type ComputedNodeScope = boolean | 'nested-items'

/**
 * @description Scope for recognising component children under a data field
 * @summary Only container children may be re-recognised as components; a `type`
 * inside raw display data has no component meaning.
 * @param {unknown} type Parent node type.
 * @param {string} key Field key.
 * @param {ComputedNodeScope} parentScope Inherited scope.
 * @returns {ComputedNodeScope} The effective scope for the child value.
 * @function
 * @memberOf module:harness-genui
 */
export function getComputedChildNodeScope(type: unknown, key: string, parentScope: ComputedNodeScope): ComputedNodeScope {
  if (parentScope === 'nested-items') return key === 'items'
  if (parentScope !== true) return false
  if (type === 'tabs') return key === 'tabs' ? 'nested-items' : false
  if (type === 'accordion') return key === 'items' ? 'nested-items' : false
  if (type === 'table') return key === 'details'
  return key === 'items' && ['row', 'col', 'grid', 'card', 'carousel', 'list'].includes(String(type))
}

/**
 * @description Select the template scope for nested display data
 * @summary Entering a `blocks` matrix narrows the scope to row and cell text;
 * crossing a component boundary resets an inherited scope.
 * @param {unknown} type Parent node type.
 * @param {string} key Field key.
 * @param {ComputedTemplateScope} parentScope Inherited scope.
 * @returns {ComputedTemplateScope} The effective template scope.
 * @function
 * @memberOf module:harness-genui
 */
export function getComputedTemplateScope(type: unknown, key: string, parentScope: ComputedTemplateScope): ComputedTemplateScope {
  if (typeof type === 'string') {
    if (type === 'blocks' && key === 'rows') return 'blocks-row'
    return isComputedTemplateField(type, key)
  }
  if (parentScope === 'blocks-row') {
    if (key === 'cells') return 'blocks-cell'
    return key === 'label'
  }
  if (parentScope === 'blocks-cell') return key === 'text' || key === 'sub'
  return parentScope
}

/**
 * @description Result of evaluating a spec's computed fields
 * @typedef {Object} ComputedEvaluation
 * @property {Record<string, number>} values Numeric values by computed id.
 * @property {Record<string, string>} formatted Display strings by computed id.
 * @property {Record<string, string>} errors Error messages by computed id.
 * @memberOf module:harness-genui
 */
export interface ComputedEvaluation {
  values: Record<string, number>
  formatted: Record<string, string>
  errors: Record<string, string>
}

/**
 * @description Topologically ordered computed definitions
 * @typedef {Object} ComputedGraph
 * @property {GenuiComputed[]} order Definitions in execution order.
 * @property {Record<string, string>} errors Dependency/limit errors by id.
 * @memberOf module:harness-genui
 */
export interface ComputedGraph {
  order: GenuiComputed[]
  errors: Record<string, string>
}

/**
 * @description Collect non-password field ids readable by computed expressions
 * @param {GenuiSpec} spec The repaired spec.
 * @returns {Set<string>} Field ids matching the expression identifier rules.
 * @function
 * @memberOf module:harness-genui
 */
export function getComputedInputIds(spec: GenuiSpec): Set<string> {
  const ids = new Set<string>()
  walkGenuiNodes(spec, node => {
    if (node.type !== 'input' && node.type !== 'select' && node.type !== 'slider' && node.type !== 'textarea') return
    if (node.type === 'input' && node.inputType === 'password') return
    if (node.id !== undefined && COMPUTED_ID.test(node.id)) ids.add(node.id)
  })
  return ids
}

/**
 * @description Collect field ids declared more than once as numeric inputs
 * @param {GenuiSpec} spec The repaired spec.
 * @returns {string[]} Duplicate field ids.
 * @function
 * @memberOf module:harness-genui
 */
export function getDuplicateComputedInputIds(spec: GenuiSpec): string[] {
  const counts = new Map<string, number>()
  walkGenuiNodes(spec, node => {
    if (node.type !== 'input' && node.type !== 'select' && node.type !== 'slider' && node.type !== 'textarea') return
    if (node.type === 'input' && node.inputType === 'password') return
    if (node.id !== undefined && COMPUTED_ID.test(node.id)) counts.set(node.id, (counts.get(node.id) ?? 0) + 1)
  })
  return [...counts].filter(([, count]) => count > 1).map(([id]) => id)
}

/**
 * @description Validate computed definitions and order them by dependency
 * @summary Rejects invalid or duplicate ids, expressions that fail to compile,
 * references to duplicate inputs, and cycles; returns only definitions that can
 * run, in an order where every dependency precedes the fields that use it.
 * @param {GenuiComputed[]} definitions Declared computed fields.
 * @param {ReadonlySet<string>} inputIds Readable input field ids.
 * @param {ReadonlySet<string>} [duplicateInputIds] Duplicate input ids.
 * @param {boolean} [allowExternalReferences=false] Allow unknown identifiers
 * (treated as external references).
 * @returns {ComputedGraph} Ordered definitions and per-id errors.
 * @function
 * @memberOf module:harness-genui
 */
export function buildComputedGraph(
  definitions: readonly GenuiComputed[],
  inputIds: ReadonlySet<string>,
  duplicateInputIds: ReadonlySet<string> = new Set(),
  allowExternalReferences = false,
): ComputedGraph {
  const errors = Object.create(null) as Record<string, string>
  const formulas = new Map<string, GenuiComputed>()
  if (definitions.length > GENUI_LIMITS.maxComputedFields) {
    const firstExcess = definitions[GENUI_LIMITS.maxComputedFields]!
    errors[firstExcess.id] = `计算字段数量超过 ${GENUI_LIMITS.maxComputedFields} 个`
  }
  const declaredFormulaIds = new Set<string>()
  for (const definition of definitions.slice(0, GENUI_LIMITS.maxComputedFields)) {
    if (!COMPUTED_ID.test(definition.id)) {
      errors[definition.id] = '计算字段 ID 格式无效'
      continue
    }
    declaredFormulaIds.add(definition.id)
    if (inputIds.has(definition.id) || formulas.has(definition.id)) {
      errors[definition.id] = '计算字段 ID 重复'
      continue
    }
    formulas.set(definition.id, definition)
  }

  const symbols = Object.fromEntries([...inputIds, ...formulas.keys()].map(id => [id, 0]))
  const programs = new Map<string, string[]>()
  for (const [id, definition] of formulas) {
    const program = compileMathExprProgram(definition.expr, { vars: symbols, allowImplicitVariables: false, allowUnboundVariables: allowExternalReferences })
    if (program === null) {
      errors[id] = '表达式无效或引用了未声明字段'
      continue
    }
    const duplicateInput = program.variables.find(name => duplicateInputIds.has(name))
    if (duplicateInput !== undefined) errors[id] = `输入字段 ${duplicateInput} ID 重复，无法计算`
    programs.set(id, program.variables.filter(name => declaredFormulaIds.has(name)))
  }

  const order: GenuiComputed[] = []
  const state = new Map<string, 'visiting' | 'visited'>()
  const path: string[] = []
  const visit = (id: string): void => {
    if (state.get(id) === 'visited' || errors[id] !== undefined) return
    if (state.get(id) === 'visiting') {
      const start = path.indexOf(id)
      for (const cycleId of path.slice(start)) errors[cycleId] = '存在循环依赖'
      return
    }
    state.set(id, 'visiting')
    path.push(id)
    for (const dependency of programs.get(id) ?? []) {
      visit(dependency)
      if (errors[dependency] !== undefined && errors[id] === undefined) errors[id] = `依赖字段 ${dependency} 无效`
    }
    path.pop()
    state.set(id, 'visited')
    const definition = formulas.get(id)
    if (definition !== undefined && errors[id] === undefined) order.push(definition)
  }
  for (const id of formulas.keys()) visit(id)
  return { order, errors }
}

/** 收集表单规格中的初始值，供首次渲染的计算读取。 */
function collectInputDefaults(spec: GenuiSpec): Record<string, string> {
  const defaults = Object.create(null) as Record<string, string>
  walkGenuiNodes(spec, node => {
    if (node.type !== 'input' && node.type !== 'textarea' && node.type !== 'slider' && node.type !== 'select') return
    if (node.id === undefined) return
    if (node.type === 'input' && node.inputType !== 'password' && node.value !== undefined) defaults[node.id] = node.value
    if (node.type === 'textarea' && node.value !== undefined) defaults[node.id] = node.value
    if (node.type === 'slider') defaults[node.id] = String(node.value ?? node.min ?? 0)
    if (node.type === 'select' && node.selected !== undefined) defaults[node.id] = node.options[node.selected] ?? ''
  })
  return defaults
}

/** 按字段指定的 Intl.NumberFormat 选项生成显示文本。 */
function formatComputedValue(value: number, format: GenuiComputedFormat | undefined): string {
  if (format === undefined) return String(value)
  const options: Intl.NumberFormatOptions = {
    style: format.style ?? 'decimal',
    ...(format.currency === undefined ? {} : { currency: format.currency }),
    ...(format.minimumFractionDigits === undefined ? {} : { minimumFractionDigits: format.minimumFractionDigits }),
    ...(format.maximumFractionDigits === undefined ? {} : { maximumFractionDigits: format.maximumFractionDigits }),
  }
  try {
    return new Intl.NumberFormat(format.locale, options).format(value)
  } catch {
    return String(value)
  }
}

/**
 * @description Read input fields and evaluate all usable computed values
 * @summary Seeds evaluation with declared input defaults, then evaluates the
 * dependency-ordered graph and applies each field's `Intl.NumberFormat`
 * formatting. A value in `fields` is readable whatever control wrote it, unless
 * it is a password input, which no formula reads. Failures are recorded per id
 * rather than thrown, and a format `Intl` refuses shows the plain number.
 * @param {GenuiSpec} spec The repaired spec.
 * @param {Readonly<Record<string, string>>} fields Current field values.
 * @returns {ComputedEvaluation} Values, formatted strings, and errors.
 * @function
 * @memberOf module:harness-genui
 */
export function evaluateComputed(spec: GenuiSpec, fields: Readonly<Record<string, string>>): ComputedEvaluation {
  const inputIds = getComputedInputIds(spec)
  const definitions = spec.computed ?? []
  const secretIds = new Set<string>()
  walkGenuiNodes(spec, node => {
    if (node.type === 'input' && node.inputType === 'password' && node.id !== undefined) secretIds.add(node.id)
  })
  // A value the block holds is readable too, whatever control wrote it; a password never is.
  for (const id of Object.keys(fields)) {
    if (COMPUTED_ID.test(id) && !secretIds.has(id) && !definitions.some(item => item.id === id)) inputIds.add(id)
  }
  const duplicateInputIds = new Set(getDuplicateComputedInputIds(spec))
  const graph = buildComputedGraph(definitions, inputIds, duplicateInputIds)
  const errors = Object.assign(Object.create(null) as Record<string, string>, graph.errors)
  const computedIds = definitions.slice(0, GENUI_LIMITS.maxComputedFields).map(item => item.id)
  const fieldValues = { ...collectInputDefaults(spec), ...fields }
  const numericValues = Object.create(null) as Record<string, number>
  const formatted = Object.create(null) as Record<string, string>

  for (const definition of graph.order) {
    const programVariables = Object.create(null) as Record<string, number>
    const programReferences = compileMathExprProgram(definition.expr, {
      vars: Object.fromEntries([...inputIds, ...computedIds].map(id => [id, 0])),
      allowImplicitVariables: false,
    })
    if (programReferences === null) {
      errors[definition.id] = '表达式无效或引用了未声明字段'
      continue
    }
    let invalidInput: string | undefined
    for (const name of programReferences.variables) {
      if (Object.hasOwn(numericValues, name)) {
        programVariables[name] = numericValues[name]!
        continue
      }
      if (!inputIds.has(name)) {
        invalidInput = name
        break
      }
      const raw = Object.hasOwn(fieldValues, name) ? fieldValues[name] : undefined
      const value = raw === undefined ? undefined : parseDecimalNumber(raw)
      if (value === undefined) {
        invalidInput = name
        break
      }
      numericValues[name] = value
      programVariables[name] = value
    }
    if (invalidInput !== undefined) {
      errors[definition.id] = `字段 ${invalidInput} 需要有效数值`
      continue
    }
    const program = compileMathExprProgram(definition.expr, { vars: programVariables, allowImplicitVariables: false })
    if (program === null) {
      errors[definition.id] = '表达式无效或引用了未声明字段'
      continue
    }
    const value = program.evaluate(0)
    if (!Number.isFinite(value)) {
      errors[definition.id] = '计算结果超出有效数值范围'
      continue
    }
    numericValues[definition.id] = value
    formatted[definition.id] = formatComputedValue(value, definition.format)
  }

  return { values: Object.fromEntries(Object.entries(numericValues).filter(([id]) => !inputIds.has(id))), formatted, errors }
}

/** 递归解析模板文字与数值对象引用。 */
function resolveComputedValue(
  value: unknown,
  key: string | undefined,
  result: ComputedEvaluation,
  referenceAllowed = false,
  chartReference = false,
  tableCellReference = false,
  templateAllowed: ComputedTemplateScope = false,
  nodeScope: ComputedNodeScope = false,
): unknown {
  if (typeof value === 'string') {
    if (!templateAllowed || key === 'id' || key === 'type' || key === 'expr' || key === 'action' || key === 'href' || key === 'src' || key === 'poster') return value
    return value.replace(COMPUTED_REFERENCE_PATTERN, (_match, id: string) => result.formatted[id] ?? t('computed.invalidValue'))
  }
  if (nodeScope === false && !referenceAllowed && !templateAllowed) return value
  if (Array.isArray(value)) return value.map(item => resolveComputedValue(item, undefined, result, referenceAllowed, chartReference, tableCellReference, templateAllowed, nodeScope))
  if (value === null || typeof value !== 'object') return value
  const record = value as Record<string, unknown>
  const nodeType = nodeScope === true ? record['type'] : undefined
  if (referenceAllowed && Object.keys(record).length === 1 && typeof record['$computed'] === 'string') {
    if (!Object.hasOwn(result.values, record['$computed'])) return chartReference ? null : t('computed.invalidValue')
    const computedValue = result.values[record['$computed']]!
    if (tableCellReference) {
      const cell: GenuiComputedCell = {
        [GENUI_COMPUTED_CELL]: true,
        value: computedValue,
        formatted: result.formatted[record['$computed']] ?? String(computedValue),
      }
      return cell
    }
    return chartReference && Math.abs(computedValue) > 1e12 ? null : computedValue
  }
  const resolved = Object.fromEntries(Object.entries(record).map(([entryKey, entryValue]) => [
    entryKey,
    resolveComputedValue(entryValue, entryKey, result,
      nodeType === 'table' && entryKey === 'rows'
        || (nodeType === 'chart' || nodeType === 'echart') && (entryKey === 'data' || entryKey === 'series')
        || nodeType === 'echart' && entryKey === 'option'
        || referenceAllowed,
      (nodeType === 'chart' || nodeType === 'echart') && (entryKey === 'data' || entryKey === 'series' || entryKey === 'option')
        || chartReference,
      nodeType === 'table' && entryKey === 'rows' || tableCellReference,
      getComputedTemplateScope(nodeType, entryKey, templateAllowed),
      getComputedChildNodeScope(nodeType, entryKey, nodeScope)),
  ]))
  // 选中项使用稳定的原始模板作为身份，显示文案可随计算结果更新。
  if (nodeType === 'checkbox' && typeof record['label'] === 'string') {
    Object.assign(resolved, { [GENUI_CHECKBOX_VALUE]: record['label'] })
  }
  // ECharts 使用位置类别，缺失值需要保留原位置；原生图表只接收完整数据点。
  if (nodeType === 'chart' && Array.isArray(resolved['data'])) {
    resolved['data'] = resolved['data'].filter(point => point !== null && typeof point === 'object'
      && (point as Record<string, unknown>)['value'] !== null)
  }
  return resolved
}

/**
 * @description Resolve computed template/number references into a render-ready spec
 * @summary Replaces `{{id}}` template references and `{ $computed }` values with
 * the evaluation results, producing a copy. Missing values are handled per node
 * type (for example, native charts drop incomplete points while ECharts keeps
 * positional categories).
 * @param {GenuiSpec} spec The original repaired spec.
 * @param {ComputedEvaluation} result Evaluation for the current field state.
 * @returns {GenuiSpec} A copy with references resolved.
 * @function
 * @memberOf module:harness-genui
 */
export function resolveComputedSpec(spec: GenuiSpec, result: ComputedEvaluation): GenuiSpec {
  const items = resolveComputedValue(spec.items, undefined, result, false, false, false, false, true) as GenuiNode[]
  const title = spec.title === undefined ? undefined : resolveComputedValue(spec.title, undefined, result, false, false, false, true) as string
  return { ...spec, ...(title === undefined ? {} : { title }), items }
}
