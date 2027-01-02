import { CHART_KINDS, COMPONENT_SCHEMAS, WHEN_OPS, OFFERED_ECHART_PRESETS, GENUI_NATIVE_TYPES, getComponentSchema, BLOCK_CELL_TONES } from "../runtime/schema";
import { GENUI_LIMITS } from "../runtime/limits";
import { isTableDetailReachable, tableRowsForDetails } from "../table-details";
import { color, enu, obj, safeMediaSrc } from "../runtime/value-utils";
import { validateMap } from "../map-data";
import { validateSchedule } from "../schedule-data";
import { isDatePickerValueValid, isIsoDate } from "../date-picker";
import { getComputedTemplateScope, getComputedChildNodeScope } from "../computed";
import type { ComputedTemplateScope, ComputedNodeScope } from "../computed";
import { PROGRESS_VALUE_ERROR } from "./constants";
import { hasDerivableTableColumns, validateRegistryFields } from "./fields";
import { repairComputedRef } from "./repair-computed";
import { jsonValueTooDeep } from "./repair-parts";
import { isRepairableListItem } from "./repair-node";

type Walker = (list: unknown, depth: number, path: string) => void

/** 校验模板文字与图表、表格中的计算引用是否指向已声明字段。 */
export function validateComputedReferences(title: unknown, items: unknown, computedIds: ReadonlySet<string>, errors: string[], allowExternalReferences = false): void {
  const visited = new WeakSet<object>()
  let visitedCount = 0
  const visit = (value: unknown, path: string, referenceAllowed: boolean, depth: number, templateAllowed: ComputedTemplateScope = false, nodeScope: ComputedNodeScope = false): void => {
    if (depth > GENUI_LIMITS.maxDepth * 2 || visitedCount >= GENUI_LIMITS.maxNodes * 8) return
    if (typeof value === 'string') {
      if (!templateAllowed) return
      for (const match of value.matchAll(/\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g)) {
        const id = match[1]!
        if (!allowExternalReferences && !computedIds.has(id)) errors.push(`${path} references unknown computed field '${id}'`)
      }
      return
    }
    if (value === null || typeof value !== 'object') return
    if (nodeScope === false && !referenceAllowed && !templateAllowed) return
    if (visited.has(value)) return
    visited.add(value)
    visitedCount += 1
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}[${index}]`, referenceAllowed, depth + 1, templateAllowed, nodeScope))
      return
    }
    const record = value as Record<string, unknown>
    const nodeType = nodeScope === true ? record.type : undefined
    if (referenceAllowed && Object.keys(record).length === 1 && typeof record.$computed === 'string') {
      if (!allowExternalReferences && !computedIds.has(record.$computed)) errors.push(`${path} references unknown computed field '${record.$computed}'`)
      return
    }
    for (const [key, child] of Object.entries(record)) {
      const childAllowsReference = referenceAllowed
        || nodeType === 'table' && key === 'rows'
        || (nodeType === 'chart' || nodeType === 'echart') && (key === 'data' || key === 'series')
        || nodeType === 'echart' && key === 'option'
      visit(child, `${path}.${key}`, childAllowsReference, depth + 1, getComputedTemplateScope(nodeType, key, templateAllowed), getComputedChildNodeScope(nodeType, key, nodeScope))
    }
  }
  visit(title, 'spec.title', false, 0, true)
  visit(items, 'spec.items', false, 0, false, true)
}

function validateChartData(value: unknown, at: string, errors: string[]): void {
  if (!Array.isArray(value)) return
  for (let index = 0; index < value.length; index++) {
    const datum = obj(value[index])
    const path = `${at}[${index}]`
    if (datum === undefined) {
      errors.push(`${path} must be an object`)
      continue
    }
    if (typeof datum.label !== 'string') errors.push(`${path}.label must be a string`)
    if ((typeof datum.value !== 'number' || !Number.isFinite(datum.value))
      && repairComputedRef(datum.value) === undefined) {
      errors.push(`${path}.value must be a finite number`)
    }
    if (datum.color !== undefined && typeof datum.color !== 'string') {
      errors.push(`${path}.color must be a string`)
    }
  }
}

function validateChartSeries(value: unknown, at: string, errors: string[]): void {
  if (!Array.isArray(value)) return
  for (let index = 0; index < value.length; index++) {
    const series = obj(value[index])
    const path = `${at}[${index}]`
    if (series === undefined) {
      errors.push(`${path} must be an object`)
      continue
    }
    if (typeof series.label !== 'string') errors.push(`${path}.label must be a string`)
    if (series.color !== undefined && typeof series.color !== 'string') {
      errors.push(`${path}.color must be a string`)
    }
    if (!Array.isArray(series.data)) errors.push(`${path}.data must be an array`)
    validateChartData(series.data, `${path}.data`, errors)
  }
}

export function validateChartNode(v: Record<string, unknown>, at: string, errors: string[]): void {
  if (!Array.isArray(v.data) && !Array.isArray(v.series)) {
    errors.push(`${at}: type 'chart' requires data or series (array)`)
  }
  if (v.variant !== undefined) errors.push(`${at}.variant is unsupported; use kind`)
  if (v.data !== undefined && !Array.isArray(v.data)) errors.push(`${at}.data must be an array`)
  if (v.series !== undefined && !Array.isArray(v.series)) errors.push(`${at}.series must be an array`)
  if (v.kind !== undefined
    && (typeof v.kind !== 'string'
      || !CHART_KINDS.includes(v.kind as typeof CHART_KINDS[number]))) {
    errors.push(`${at}.kind must be bars, line, or donut`)
  }
  const kind = v.kind === undefined ? 'bars' : v.kind
  const series = Array.isArray(v.series) ? v.series : undefined
  // Grouped bars legitimately carry `data: []` and keep every point in
  // `series`; only an empty data array with NO series is undrawable.
  if (Array.isArray(v.data) && v.data.length === 0 && (series === undefined || series.length === 0)) {
    errors.push(`${at}.data must not be empty`)
  }
  if (series !== undefined) {
    if (series.length === 0) errors.push(`${at}.series must not be empty`)
    // A line chart accepts `series` (one line per entry); the donut is a
    // share-of-total shape and stays single-series.
    if (kind === 'donut') errors.push(`${at}.series is only supported for bars and line`)
    for (let index = 0; index < series.length; index++) {
      const entry = obj(series[index])
      if (entry !== undefined && Array.isArray(entry.data) && entry.data.length === 0) {
        errors.push(`${at}.series[${index}].data must not be empty`)
      }
    }
  }
  if (kind === 'donut' && v.data === undefined) {
    errors.push(`${at}.data is required for donut`)
  }
  if (kind === 'line' && v.data === undefined && (series === undefined || series.length === 0)) {
    errors.push(`${at}.data is required for line (or provide series)`)
  }
  validateChartData(v.data, `${at}.data`, errors)
  validateChartSeries(v.series, `${at}.series`, errors)
}

/** Validate table rows before repair can silently remove malformed cells; `null` is an empty cell. */
function validateTableRows(value: unknown, at: string, errors: string[]): void {
  if (!Array.isArray(value)) return
  for (let rowIndex = 0; rowIndex < value.length; rowIndex++) {
    const row = value[rowIndex]
    if (obj(row) !== undefined) continue
    if (!Array.isArray(row)) {
      errors.push(`${at}[${rowIndex}] must be an array or object`)
      continue
    }
    for (let cellIndex = 0; cellIndex < row.length; cellIndex++) {
      const cell = row[cellIndex]
      if (cell !== null && cell !== undefined && typeof cell !== 'string' && (typeof cell !== 'number' || !Number.isFinite(cell))
        && repairComputedRef(cell) === undefined) {
        errors.push(`${at}[${rowIndex}][${cellIndex}] must be a string, finite number or null`)
      }
    }
  }
}

/** 按单日期或日期范围模式校验日期控件的数据。 */
function validateDatePicker(value: Record<string, unknown>, at: string, errors: string[]): void {
  const mode = value.mode === 'range' ? 'range' : 'single'
  const minimum = value.min
  const maximum = value.max
  if (minimum !== undefined && !isIsoDate(minimum)) errors.push(`${at}.min must be a valid YYYY-MM-DD date`)
  if (maximum !== undefined && !isIsoDate(maximum)) errors.push(`${at}.max must be a valid YYYY-MM-DD date`)
  if (isIsoDate(minimum) && isIsoDate(maximum) && minimum > maximum) errors.push(`${at}.min must not be after max`)
  if (value.value === undefined) return

  const dates = mode === 'range' && typeof value.value === 'string' ? value.value.split('/') : [value.value]
  if (mode === 'range' && dates.length !== 2) {
    errors.push(`${at}.value must contain start/end dates in range mode`)
    return
  }
  if (!dates.every(isIsoDate)) {
    errors.push(`${at}.value must use valid YYYY-MM-DD dates`)
    return
  }
  const dateValues = dates as string[]
  const start = dateValues[0]!
  const end = dateValues[1]
  if (end !== undefined && start > end) errors.push(`${at}.value start date must not be after end date`)
  if (isIsoDate(minimum) && dateValues.some(date => date < minimum)) errors.push(`${at}.value must not be before min`)
  if (isIsoDate(maximum) && dateValues.some(date => date > maximum)) errors.push(`${at}.value must not be after max`)
  if (typeof value.value === 'string' && !isDatePickerValueValid(value.value, mode, isIsoDate(minimum) ? minimum : undefined, isIsoDate(maximum) ? maximum : undefined)) {
    errors.push(`${at}.value is outside the date-picker mode or range`)
  }
}

export function validateNode(value: unknown, depth: number, at: string, errors: string[], walk: Walker): void {
  if (depth > GENUI_LIMITS.maxDepth) {
    errors.push(`${at}: exceeds max depth ${GENUI_LIMITS.maxDepth}`)
    return
  }
  const v = obj(value)
  if (v === undefined) {
    errors.push(`${at}: must be an object`)
    return
  }
  const type = v.type
  if (typeof type !== 'string') {
    errors.push(`${at}: missing string 'type'`)
    return
  }
  // `when` / `enableWhen` are valid on any node, so they are checked before the
  // per-type switch.
  for (const key of ['when', 'enableWhen'] as const) {
    if (v[key] === undefined) continue
    const when = obj(v[key])
    if (when === undefined) { errors.push(`${at}.${key}: must be an object`); continue }
    if (typeof when.field !== 'string' || when.field.trim() === '') errors.push(`${at}.${key}.field: requires a field id or group (string)`)
    if (enu(when.op, WHEN_OPS) === undefined) errors.push(`${at}.${key}.op: must be one of ${WHEN_OPS.join(' / ')}`)
    if ((when.op === 'in' || when.op === 'not-in') && !Array.isArray(when.value)) {
      errors.push(`${at}.${key}.value: '${String(when.op)}' requires an array`)
    }
  }
  const isStr = (name: string): void => { if (v[name] !== undefined && typeof v[name] !== 'string') errors.push(`${at}: '${name}' must be a string`) }
  const isNum = (name: string): void => { if (v[name] !== undefined && (typeof v[name] !== 'number' || !Number.isFinite(v[name]))) errors.push(`${at}: '${name}' must be a finite number`) }
  switch (type) {
    case 'text':
      if (typeof v.content !== 'string' && typeof v.text !== 'string') {
        errors.push(`${at}: type 'text' requires content or text (string)`)
      }
      isStr('content')
      isStr('text')
      break
    case 'row': case 'col': case 'card': case 'grid': case 'carousel':
      if (!Array.isArray(v.items)) errors.push(`${at}: type '${type}' requires items (array)`)
      walk(type === 'carousel' && Array.isArray(v.items) ? v.items.slice(0, GENUI_LIMITS.maxCarouselItems) : v.items, depth + 1, `${at}.items`)
      if (type === 'grid') isNum('cols')
      break
    case 'button': case 'checkbox': case 'link': case 'switch':
      if (typeof v.label !== 'string') errors.push(`${at}: type '${type}' requires label (string)`)
      isStr('label')
      break
    case 'image-group':
      if (!Array.isArray(v.items)) errors.push(`${at}: type 'image-group' requires items (array)`)
      else v.items.slice(0, GENUI_LIMITS.maxImageGroupItems).forEach((item, index) => {
        const image = obj(item)
        if (image !== undefined && typeof image.src === 'string' && safeMediaSrc(image.src) === undefined) {
          errors.push(`${at}.items[${index}].src must be an http(s) or relative media URL`)
        }
      })
      break
    case 'choices': {
      if (!Array.isArray(v.items) || v.items.length === 0) {
        errors.push(`${at}: type 'choices' requires items (non-empty array)`)
        break
      }
      if (v.items.length > 8) errors.push(`${at}: 'choices' keeps at most 8 options`)
      // Every choices submit must have an action so the selection can be sent.
      // Prompt the model to supply action instead of silently dropping submit.
      if (typeof v.submit === 'string' && v.submit.trim() !== ''
        && (typeof v.action !== 'string' || v.action.trim() === '')) {
        errors.push(`${at}: 'choices' with submit requires action — add a non-empty action to send the selection`)
      }
      v.items.slice(0, 8).forEach((item: unknown, index: number) => {
        const choice = obj(item)
        if (choice === undefined || typeof choice.label !== 'string' || choice.label.trim() === '') {
          errors.push(`${at}.items[${index}]: requires label (string)`)
        }
      })
      isStr('title')
      isStr('prompt')
      isStr('mode')
      isStr('submit')
      break
    }
    case 'compare':
      for (const side of ['before', 'after'] as const) {
        const panel = obj(v[side])
        if (panel === undefined) {
          errors.push(`${at}: type 'compare' requires ${side} (object with src)`)
          continue
        }
        if (typeof panel.src !== 'string') {
          errors.push(`${at}.${side}: requires src (string)`)
        } else if (safeMediaSrc(panel.src) === undefined) {
          errors.push(`${at}.${side}.src must be an http(s) or relative media URL`)
        }
      }
      isStr('title')
      isStr('mode')
      break
    case 'image': case 'audio': case 'video':
      if (typeof v.src !== 'string') errors.push(`${at}: type '${type}' requires src (string)`)
      isStr('src')
      isStr('alt')
      if (type === 'video') isStr('poster')
      break
    case 'slider':
      isStr('label')
      isNum('min'); isNum('max'); isNum('step'); isNum('value')
      break
    case 'date-picker':
      isStr('label'); isStr('value'); isStr('min'); isStr('max'); isStr('id')
      validateDatePicker(v, at, errors)
      break
    case 'segmented-control':
      isStr('label'); isStr('value'); isStr('id'); isStr('action')
      if (!Array.isArray(v.options) || v.options.length === 0) {
        errors.push(`${at}: type 'segmented-control' requires a non-empty options array`)
      } else {
        if (v.options.length > GENUI_LIMITS.maxOptions) errors.push(`${at}: 'segmented-control' keeps at most ${GENUI_LIMITS.maxOptions} options`)
        if (v.options.some(option => typeof option !== 'string' || option.trim() === '')) errors.push(`${at}.options must contain non-empty strings`)
        if (typeof v.value === 'string' && !v.options.includes(v.value)) errors.push(`${at}.value must match an option`)
        if (new Set(v.options).size !== v.options.length) errors.push(`${at}.options must be unique`)
      }
      break
    case 'input': case 'textarea':
      isStr('label'); isStr('placeholder'); isStr('value')
      break
    case 'select': case 'radio':
      if (!Array.isArray(v.options)) errors.push(`${at}: type '${type}' requires options (array)`)
      break
    case 'submit':
      if (typeof v.label !== 'string') errors.push(`${at}: type 'submit' requires label (string)`)
      // 本地判卷可以不设置 action；不满足判卷条件时，渲染器会禁用无 action 的按钮。
      break
    case 'badge':
      if (typeof v.label !== 'string' && typeof v.text !== 'string' && typeof v.value !== 'string') {
        errors.push(`${at}: type 'badge' requires label, text, or value (string)`)
      }
      isStr('label')
      isStr('text')
      isStr('value')
      break
    case 'hero':
      if (typeof v.title !== 'string') errors.push(`${at}: type 'hero' requires title (string)`)
      isStr('subtitle')
      break
    case 'stat':
      if (typeof v.label !== 'string') errors.push(`${at}: type 'stat' requires label (string)`)
      if (typeof v.value !== 'string') errors.push(`${at}: type 'stat' requires value (string)`)
      isStr('delta')
      break
    case 'progress':
      if (typeof v.value !== 'number' || !Number.isFinite(v.value) || (v.value as number) < 0 || (v.value as number) > 100) {
        errors.push(`${at}: ${PROGRESS_VALUE_ERROR}`)
      }
      isNum('value')
      break
    case 'avatar':
      if (typeof v.name !== 'string') errors.push(`${at}: type 'avatar' requires name (string)`)
      break
    case 'list':
      if (!Array.isArray(v.items)) errors.push(`${at}: type 'list' requires items (array)`)
      if (Array.isArray(v.items)) {
        let keptItems = 0
        // Descend into typed children so validation agrees with repair and
        // rendering (they recurse into list items as GenuiNodes). Strings and
        // {title,desc} list-item shapes are not nodes and are skipped.
        for (let i = 0; i < v.items.length; i++) {
          if (keptItems >= GENUI_LIMITS.maxListItems) break
          const value = v.items[i]
          const item = obj(value)
          if (item !== undefined && typeof item.type === 'string') {
            validateNode(item, depth + 1, `${at}.items[${i}]`, errors, walk)
          }
          if (isRepairableListItem(value, depth + 1)) keptItems += 1
        }
      }
      break
    case 'table':
      // `columns` may be satisfied by the 2D body itself (repair derives the
      // header from the leading row); only a body that cannot state its
      // columns is a contract error.
      if (!Array.isArray(v.columns) && !hasDerivableTableColumns(v)) errors.push(`${at}: type 'table' requires columns (array)`)
      if (!Array.isArray(v.rows)) errors.push(`${at}: type 'table' requires rows (array)`)
      if (v.types !== undefined && !Array.isArray(v.types)) {
        errors.push(`${at}.types must be an array of column cell types`)
      }
      if (v.details !== undefined && !Array.isArray(v.details)) {
        errors.push(`${at}.details must be an array aligned with rows`)
      }
      if (Array.isArray(v.details)) {
        const table = { columns: v.columns, rows: v.rows, types: v.types }
        const rowCount = tableRowsForDetails(table).length
        if (v.details.length > rowCount) errors.push(`${at}.details must not contain more entries than rows`)
        for (let i = 0; i < Math.min(v.details.length, rowCount); i++) {
          const detail = v.details[i]
          if (detail === null || !isTableDetailReachable(table, i)) continue
          if (!Array.isArray(detail)) {
            errors.push(`${at}.details[${i}] must be an array or null`)
            continue
          }
          walk(detail, depth + 1, `${at}.details[${i}]`)
        }
      }
      validateTableRows(v.rows, `${at}.rows`, errors)
      break
    case 'chart':
      validateChartNode(v, at, errors)
      break
    case 'tabs': {
      if (!Array.isArray(v.tabs)) errors.push(`${at}: type 'tabs' requires tabs (array)`)
      if (Array.isArray(v.tabs)) {
        for (let i = 0; i < v.tabs.length; i++) {
          const t = obj(v.tabs[i])
          if (t === undefined) { errors.push(`${at}.tabs[${i}] must be an object`); continue }
          if (typeof t.label !== 'string') errors.push(`${at}.tabs[${i}].label must be a string`)
          walk(t.items, depth + 1, `${at}.tabs[${i}].items`)
        }
      }
      break
    }
    case 'plot':
      if (!Array.isArray(v.series)) errors.push(`${at}: type 'plot' requires series (array)`)
      break
    case 'callout':
      if (typeof v.content !== 'string') errors.push(`${at}: type 'callout' requires content (string)`)
      break
    case 'steps':
      if (!Array.isArray(v.steps)) errors.push(`${at}: type 'steps' requires steps (array)`)
      break
    case 'keyvalue':
      if (!Array.isArray(v.pairs)) errors.push(`${at}: type 'keyvalue' requires pairs (array)`)
      break
    case 'diff':
      if (!Array.isArray(v.diffs)) errors.push(`${at}: type 'diff' requires diffs (array)`)
      break
    case 'divider':
    case 'spacer':
      // No required fields; declared-field kinds are covered by the registry
      // check below. Missing cases here made validate_decaf_ui reject ANY fence
      // containing them as "unknown type" (found via the divider.label test).
      break
    case 'json':
      if (!('value' in v)) errors.push(`${at}: type 'json' requires value`)
      else if (jsonValueTooDeep(v.value, GENUI_LIMITS.maxJsonDepth)) {
        errors.push(`${at}.value nesting depth exceeds JSON limit ${GENUI_LIMITS.maxJsonDepth}; flatten or split the value`)
      }
      break
    case 'code':
      if (typeof v.code !== 'string') errors.push(`${at}: type 'code' requires code (string)`)
      break
    case 'accordion':
      if (!Array.isArray(v.items)) errors.push(`${at}: type 'accordion' requires items (array)`)
      if (Array.isArray(v.items)) {
        for (let i = 0; i < v.items.length; i++) {
          const item = obj(v.items[i])
          if (item === undefined) { errors.push(`${at}.items[${i}] must be an object`); continue }
          if (typeof item.title !== 'string') errors.push(`${at}.items[${i}].title must be a string`)
          walk(item.items, depth + 1, `${at}.items[${i}].items`)
        }
      }
      break
    case 'copy':
      if (typeof v.text !== 'string') errors.push(`${at}: type 'copy' requires text (string)`)
      break
    case 'editor':
      if (typeof v.id !== 'string' || typeof v.value !== 'string') errors.push(`${at}: type 'editor' requires id and value (strings)`)
      else if (v.value.length > GENUI_LIMITS.maxEditorChars) errors.push(`${at}.value exceeds editor limit ${GENUI_LIMITS.maxEditorChars}`)
      break
    case 'entity-card':
      if (typeof v.name !== 'string') errors.push(`${at}: type 'entity-card' requires name (string)`)
      break
    case 'x-post':
    case 'linkedin-post': {
      const author = obj(v.author)
      if (author === undefined || typeof author.name !== 'string') errors.push(`${at}: type '${type}' requires author.name (string)`)
      else if (author.avatar !== undefined && safeMediaSrc(author.avatar) === undefined) errors.push(`${at}.author.avatar must be an http(s) or same-origin relative image URL`)
      const imageLists: Array<[unknown, string]> = []
      if (type === 'x-post') {
        if (!Array.isArray(v.posts) || v.posts.length === 0) errors.push(`${at}: type 'x-post' requires posts (non-empty array of {text})`)
        else {
          v.posts.slice(0, GENUI_LIMITS.maxXThreadPosts).forEach((post, i) => { const record = obj(post); if (record !== undefined) imageLists.push([record.images, `${at}.posts[${i}].images`]) })
        }
        isNum('limit')
      } else {
        if (typeof v.text !== 'string') errors.push(`${at}: type 'linkedin-post' requires text (string)`)
        imageLists.push([v.images, `${at}.images`])
      }
      for (const [images, path] of imageLists) {
        if (images === undefined) continue
        if (!Array.isArray(images)) { errors.push(`${path} must be an array of image URLs`); continue }
        images.slice(0, GENUI_LIMITS.maxSocialImages).forEach((src, j) => {
          if (safeMediaSrc(src) === undefined) errors.push(`${path}[${j}] must be an http(s) or same-origin relative image URL`)
        })
      }
      break
    }
    case 'popover':
      if (typeof v.label !== 'string' || typeof v.content !== 'string') errors.push(`${at}: type 'popover' requires label and content (strings)`)
      break
    case 'svg':
      if (typeof v.code !== 'string') errors.push(`${at}: type 'svg' requires code (string)`)
      else if (v.code.length > GENUI_LIMITS.maxCode) {
        errors.push(`${at}.code length ${v.code.length} exceeds SVG limit ${GENUI_LIMITS.maxCode}; simplify or split the SVG`)
      }
      isNum('height')
      break
    case 'visual':
      // The fragment renders in an isolated sandboxed frame; it still has to be
      // non-empty markup and fit the code limit or there is nothing to show.
      if (typeof v.html !== 'string' || !v.html.trim()) errors.push(`${at}.html must be a non-empty HTML fragment`)
      else if (v.html.length > GENUI_LIMITS.maxCode) errors.push(`${at}.html length ${v.html.length} exceeds code limit ${GENUI_LIMITS.maxCode}; simplify the visual`)
      break
    case 'mermaid':
      if (typeof v.code !== 'string') errors.push(`${at}: type 'mermaid' requires code (string)`)
      break
    case 'map':
      validateMap(v, at, errors)
      break
    case 'scene3d':
      if (!Array.isArray(v.meshes)) errors.push(`${at}: type 'scene3d' requires meshes (array)`)
      break
    case 'timeline':
      if (!Array.isArray(v.items)) errors.push(`${at}: type 'timeline' requires items (array)`)
      break
    case 'schedule': case 'gantt':
      validateSchedule(v, at, errors)
      break
    case 'file-tree':
      if (!Array.isArray(v.items)) errors.push(`${at}: type 'file-tree' requires items (array)`)
      break
    case 'breadcrumb':
      if (!Array.isArray(v.items)) errors.push(`${at}: type 'breadcrumb' requires items (array)`)
      break
    case 'quiz':
      if (typeof v.question !== 'string') errors.push(`${at}: type 'quiz' requires question (string)`)
      if (!Array.isArray(v.options)) errors.push(`${at}: type 'quiz' requires options (array)`)
      break
    case 'blocks': {
      // cells 是联合类型（string | null | record），无法挂到 schema 的 nested 上，
      // 所以在这里显式校验对象那一半的形状与枚举。
      if (!Array.isArray(v.rows)) { errors.push(`${at}: type 'blocks' requires rows (array)`); break }
      isNum('columns')
      v.rows.forEach((entry, i) => {
        const row = obj(entry)
        if (row === undefined) { errors.push(`${at}.rows[${i}] must be an object`); return }
        if (!Array.isArray(row.cells)) { errors.push(`${at}.rows[${i}].cells must be an array`); return }
        row.cells.forEach((cell, j) => {
          if (cell === null || typeof cell === 'string') return
          const holder = obj(cell)
          if (holder === undefined) { errors.push(`${at}.rows[${i}].cells[${j}] must be a string, null, or object`); return }
          if (typeof holder.text !== 'string') errors.push(`${at}.rows[${i}].cells[${j}].text must be a string`)
          if (holder.tone !== undefined && !BLOCK_CELL_TONES.includes(holder.tone as never)) {
            errors.push(`${at}.rows[${i}].cells[${j}].tone must be one of ${BLOCK_CELL_TONES.join(', ')}`)
          }
          if (holder.color !== undefined && color(holder.color) === undefined) {
            errors.push(`${at}.rows[${i}].cells[${j}].color must be a literal colour or host token`)
          }
        })
      })
      break
    }
    case 'icon':
      if (typeof v.name !== 'string') errors.push(`${at}: type 'icon' requires name (string)`)
      isNum('size')
      break
    case 'arrow':
      break
    case 'diagram':
      if (v.kind !== undefined && typeof v.kind !== 'string') errors.push(`${at}: type 'diagram' requires kind (string)`)
      if (!Array.isArray(v.nodes)) errors.push(`${at}: type 'diagram' requires nodes (array)`)
      if (v.edges !== undefined && !Array.isArray(v.edges)) errors.push(`${at}: type 'diagram' requires edges (array) when present`)
      break

    case 'echart':
      // `links` alone is a valid payload: the sankey/graph presets are driven
      // by edges only. Missing it here rejected the whole fence as
      // un-renderable (the render gate turns any error into "render nothing").
      if (v.option === undefined && v.data === undefined && v.series === undefined
        && (!Array.isArray(v.links) || v.links.length === 0)) {
        errors.push(`${at}: type 'echart' requires option, data, series, or links`)
      }
      if (v.option !== undefined) errors.push(`${at}.option is no longer drawn; use preset with data or series`)
      if (v.preset !== undefined && !(OFFERED_ECHART_PRESETS as readonly unknown[]).includes(v.preset)) {
        errors.push(`${at}.preset must be one of ${OFFERED_ECHART_PRESETS.join(', ')}; for flows and relations use diagram or mermaid`)
      }
      isNum('height')
      break
    default:
      // Registered types without hand-written checks use the schema below.
      if (!Object.hasOwn(COMPONENT_SCHEMAS, type)) {
        const lower = type.toLowerCase()
        const hint = GENUI_NATIVE_TYPES.has(lower) ? `; use '${lower}'` : '; use a type from COMPONENT_SCHEMAS'
        errors.push(`${at}: unknown type '${type}'${hint}`)
      }
  }
  const definition = getComponentSchema(type)
  if (definition !== undefined) {
    validateRegistryFields(v, at, definition, errors)
  }
}
