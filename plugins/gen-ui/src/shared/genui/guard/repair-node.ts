/**
 * GenUI spec guard: resource limits, structural validation, and deterministic
 * repair for ```decaf-ui fence specs.
 *
 * The renderer path runs every fence body through `repairGenuiSpec` before
 * rendering, so a pathological or hostile spec — deep nesting, thousands of
 * nodes, oversized strings, out-of-range numbers — degrades gracefully instead
 * of stalling the UI. Repair is deterministic and prefix-stable: a component
 * that survives repair of a partial stream keeps its position when later
 * chunks arrive, so streaming re-renders stay consistent.
 *
 * Policy:
 * - Unsupported node types are rejected by validation and dropped by repair.
 * - Known types: required fields must have the right type or the node is
 *   dropped; numbers are clamped into range; strings truncated; arrays
 *   sliced to their caps; containers recursed with a depth budget.
 * - The whole spec carries a node budget; once exhausted, remaining siblings
 *   are elided.
 */

import type { GenuiWhen, GenuiComparePanel, GenuiList, GenuiNode, GenuiSpec } from "../spec";
import { isComponentRoot, wrapSingleComponentRoot } from "../spec";
import { BADGE_TONES, BUTTON_TONES, CALLOUT_TONES, CARD_TONES, CHART_KINDS, CHOICE_MODES, COMPARE_MODES, HERO_TONES, WHEN_OPS, POPOVER_PLACEMENTS, POPOVER_TRIGGERS, DATE_PICKER_MODES, ECHART_PRESETS, INPUT_TYPES, ARROW_DIRS, BLOCKS_VARIANTS, LINKEDIN_DEVICES, BLOCK_CELL_TONES, ICON_TONES, MEDIA_ASPECT_RATIOS, PROGRESS_VARIANTS, ROW_JUSTIFY, TABLE_CELL_TYPES, TEXT_ALIGNS, TEXT_SIZES, TEXT_TONES } from "../runtime/schema";
import { normalizeGenuiSpec } from "../runtime/normalize";
import { GENUI_LIMITS } from "../runtime/limits";
import { isTableDetailReachable, prepareTableRows } from "../table-details";
import { color, enu, int, num, obj, opt, safeMediaSrc, str } from "../runtime/value-utils";
import { repairMap } from "../map-data";
import { repairSchedule } from "../schedule-data";
import { classifyLinkTarget } from "../file-link";
import type { RepairCtx } from "./interfaces";
import { sanitizeEChartOption } from "./echart";
import { repairComputedFields } from "./repair-computed";
import { repairSocialAuthor, repairSocialImages, jsonValueTooDeep, repairOptionIndex, repairStrings, repairChartData, repairSeries, repairPlotSeries, repairSteps, repairPairs, repairDiffs, repairMeshes, repairDiagram, repairTimeline, repairTree, repairQuizOptions } from "./repair-parts";


/** Walk `list` with the shared node budget; drops invalid entries. */
function repairItems(list: unknown, ctx: RepairCtx, depth: number): GenuiNode[] {
  if (!Array.isArray(list)) return []
  const out: GenuiNode[] = []
  for (const item of list) {
    if (ctx.remaining <= 0) break
    ctx.remaining -= 1
    const node = repairNode(item, ctx, depth)
    if (node !== null) out.push(node)
  }
  return out
}

/** Optional explicit palette: up to 12 validated colour values. */
function paletteValues(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: string[] = []
  for (const item of v.slice(0, 12)) {
    const value = color(item)
    if (value === undefined) continue
    out.push(value)
  }
  return out.length > 0 ? out : undefined
}

/** Optional `stat.spark` series: finite numbers only, 2..60 points. */
function sparkValues(v: unknown): number[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: number[] = []
  for (const item of v.slice(0, 60)) {
    const n = typeof item === 'number' ? item : Number(item)
    if (!Number.isFinite(n)) return undefined
    out.push(n)
  }
  return out.length >= 2 ? out : undefined
}

/** Layout hints are component-agnostic: `span` and `when` survive repair on ANY
 *  node (the renderer applies them inside a layout / before paint). Kept out of
 *  the per-case switches so a new component type cannot forget them. */
function repairNode(value: unknown, ctx: RepairCtx, depth: number): GenuiNode | null {
  const node = repairNodeFields(value, ctx, depth)
  if (node === null) return null
  const raw = obj(value)
  const span = int(raw?.span, 2, 12)
  const when = repairWhen(raw?.when)
  const enableWhen = repairWhen(raw?.enableWhen)
  const disabledReason = str(raw?.disabledReason, 200)
  const extras = {
    ...(span === undefined ? {} : { span }),
    ...(when === undefined ? {} : { when }),
    ...(enableWhen === undefined ? {} : { enableWhen }),
    ...(disabledReason === undefined ? {} : { disabledReason }),
  }
  return Object.keys(extras).length === 0 ? node : ({ ...node, ...extras } as GenuiNode)
}

/** Repair a `when` clause; a malformed one is dropped (node stays visible). */
function repairWhen(value: unknown): GenuiWhen | undefined {
  const v = obj(value)
  if (v === undefined) return undefined
  const field = str(v.field, 80)
  const op = enu(v.op, WHEN_OPS)
  if (field === undefined || op === undefined) return undefined
  const raw = v.value
  const value_ = Array.isArray(raw)
    ? (raw.length > 0 && raw.length <= 12
      ? raw.filter(entry => typeof entry === 'string' || typeof entry === 'number')
        .map(entry => (typeof entry === 'number' ? entry : str(entry, 120) ?? ''))
        .filter(entry => entry !== '')
      : undefined)
    : (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean' ? raw : undefined)
  const value2 = Array.isArray(value_) && value_.length === 0 ? undefined : value_
  return { field, op, ...(value2 === undefined ? {} : { value: value2 }) }
}

function repairNodeFields(value: unknown, ctx: RepairCtx, depth: number): GenuiNode | null {
  if (depth > GENUI_LIMITS.maxDepth) return null
  const v = obj(value)
  if (v === undefined) return null
  const type = v.type
  if (typeof type !== 'string') return null
  switch (type) {
    case 'text': {
      const content = str(v.content, GENUI_LIMITS.maxString) ?? str(v.text, GENUI_LIMITS.maxString)
      if (content === undefined) return null
      // `center: true` is the legacy shorthand; a display-level size is the
      // one-per-answer focal tier (B1), so it rides the same enum gate.
      return {
        type: 'text', content,
        ...opt('size', enu(v.size, TEXT_SIZES)),
        ...opt('align', enu(v.align, TEXT_ALIGNS)),
        ...opt('tone', enu(v.tone, TEXT_TONES)),
        ...opt('mono', v.mono === true ? true : undefined),
        ...opt('center', v.center === true ? true : undefined),
      }
    }
    case 'icon': {
      // `name` 是原型链攻击面（渲染器用 Object.hasOwn 兜住），但长度仍要截断；
      // `size` 走 clamp。未知名字不在这里判死——渲染层降级成圆点。
      const name = str(v.name, 64)
      if (name === undefined) return null
      return {
        type: 'icon', name,
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('tone', enu(v.tone, ICON_TONES)),
        ...opt('size', int(v.size, 8, 96)),
        ...opt('tile', v.tile === true ? true : undefined),
      }
    }
    case 'blocks': {
      // rows/cells 是数据不是节点，此前走 default 透传，于是颜色绕过了
      // color()/SAFE_COLOR_RE、字符串绕过了 maxString。这里补齐：
      // 颜色只接受字面色或宿主令牌，字符串按 maxString 截断，行/格按 limits 截断。
      if (!Array.isArray(v.rows)) return null
      const rows = v.rows.slice(0, GENUI_LIMITS.maxBlocksRows).flatMap((entry) => {
        const row = obj(entry)
        if (row === undefined || !Array.isArray(row.cells)) return []
        const cells = row.cells.slice(0, GENUI_LIMITS.maxBlocksCells).map((cell) => {
          if (cell === null) return null
          if (typeof cell === 'string') return str(cell, GENUI_LIMITS.maxString) ?? ''
          const holder = obj(cell)
          if (holder === undefined) return null
          const text = str(holder.text, GENUI_LIMITS.maxString)
          if (text === undefined) return null
          return {
            text,
            ...opt('color', color(holder.color)),
            ...opt('tone', enu(holder.tone, BLOCK_CELL_TONES)),
            ...opt('sub', str(holder.sub, 128)),
          }
        })
        return [{
          cells,
          ...opt('label', str(row.label, 128)),
          ...opt('color', color(row.color)),
          ...opt('variant', enu(row.variant, BLOCKS_VARIANTS)),
        }]
      })
      if (rows.length === 0) return null
      return {
        type: 'blocks', rows,
        ...opt('columns', int(v.columns, 1, GENUI_LIMITS.maxBlocksCells)),
        ...opt('title', str(v.title, GENUI_LIMITS.maxString)),
        ...opt('caption', str(v.caption, GENUI_LIMITS.maxString)),
      }
    }
    case 'arrow': {
      return {
        type: 'arrow',
        ...opt('dir', enu(v.dir, ARROW_DIRS)),
        ...opt('length', int(v.length, 16, 96)),
        ...opt('label', str(v.label, 200)),
      }
    }
    case 'row': {
      return {
        type: 'row',
        items: repairItems(v.items, ctx, depth + 1),
        ...opt('wrap', v.wrap === true ? true : undefined),
        ...opt('spacer', v.spacer === true ? true : undefined),
        // Repair rebuilds every node from a hand-written field list, so a
        // schema-only addition is silently dropped here. Keep the two in sync:
        // figure headers need `justify: "center"` (icon + title over a caption).
        ...opt('justify', enu(v.justify, ROW_JUSTIFY)),
      }
    }
    case 'carousel': {
      const source = Array.isArray(v.items) ? v.items.slice(0, GENUI_LIMITS.maxCarouselItems) : []
      return {
        type: 'carousel', items: repairItems(source, ctx, depth + 1),
        ...opt('title', str(v.title, GENUI_LIMITS.maxString)),
        ...opt('itemWidth', num(v.itemWidth, 80, 640)),
        ...opt('gap', num(v.gap, 0, Number.MAX_SAFE_INTEGER / 4)),
      }
    }
    case 'image-group': {
      const source = Array.isArray(v.items) ? v.items.slice(0, GENUI_LIMITS.maxImageGroupItems) : []
      const items = source.flatMap(value => {
        const item = obj(value)
        const src = safeMediaSrc(item?.src)
        if (item === undefined || src === undefined) return []
        return [{ src, ...opt('alt', str(item.alt, GENUI_LIMITS.maxString)), ...opt('caption', str(item.caption, GENUI_LIMITS.maxString)) }]
      })
      return { type: 'image-group', items, ...opt('title', str(v.title, GENUI_LIMITS.maxString)) }
    }
    case 'editor': {
      const id = str(v.id, 200)
      const value = str(v.value, GENUI_LIMITS.maxEditorChars)
      if (id === undefined || value === undefined) return null
      return {
        type: 'editor', id, value,
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('placeholder', str(v.placeholder, GENUI_LIMITS.maxString)),
        ...opt('rows', int(v.rows, 3, 24)),
      }
    }
    case 'entity-card': {
      const name = str(v.name, GENUI_LIMITS.maxString)
      if (name === undefined) return null
      const metadata = Array.isArray(v.metadata) ? v.metadata.slice(0, GENUI_LIMITS.maxEntityMetadata).flatMap(entry => {
        const record = obj(entry)
        const label = str(record?.label, 120)
        const value = str(record?.value, GENUI_LIMITS.maxString)
        return label === undefined || value === undefined ? [] : [{ label, value }]
      }) : undefined
      const actions = Array.isArray(v.actions) ? v.actions.slice(0, GENUI_LIMITS.maxEntityActions).flatMap(entry => {
        const record = obj(entry)
        const label = str(record?.label, 120)
        const action = str(record?.action, 200)
        if (label === undefined || action === undefined) return []
        return [{ label, action, ...opt('tone', enu(record?.tone, BUTTON_TONES)) }]
      }) : undefined
      const image = safeMediaSrc(v.image)
      const hrefTarget = classifyLinkTarget(v.href)
      const href = hrefTarget.type === 'external' ? hrefTarget.href : hrefTarget.type === 'file' ? String(v.href).trim() : undefined
      return {
        type: 'entity-card', name,
        ...opt('image', image),
        ...opt('imageAlt', str(v.imageAlt, GENUI_LIMITS.maxString)),
        ...opt('description', str(v.description, GENUI_LIMITS.maxString)),
        ...opt('metadata', metadata),
        ...opt('href', href),
        ...opt('sourceLabel', str(v.sourceLabel, 120)),
        ...opt('actions', actions),
      }
    }
    case 'x-post': {
      const author = repairSocialAuthor(v.author ?? v.user)
      const rawPosts = Array.isArray(v.posts) ? v.posts : Array.isArray(v.tweets) ? v.tweets : Array.isArray(v.thread) ? v.thread : undefined
      if (author === undefined || rawPosts === undefined) return null
      const posts = rawPosts.slice(0, GENUI_LIMITS.maxXThreadPosts).flatMap(entry => {
        const record = typeof entry === 'string' ? { text: entry } : obj(entry)
        const text = str(record?.text ?? record?.content ?? record?.body, GENUI_LIMITS.maxXPostText)
        if (record === undefined || text === undefined) return []
        const images = repairSocialImages(record.images ?? record.media)
        const quoteRecord = obj(record.quote)
        const quoteText = str(quoteRecord?.text ?? quoteRecord?.content, GENUI_LIMITS.maxXPostText)
        const quote = quoteRecord === undefined || quoteText === undefined ? undefined : {
          text: quoteText,
          ...opt('name', str(quoteRecord.name, 120)),
          ...opt('handle', str(quoteRecord.handle, 60)),
        }
        return [{ text, ...opt('images', images), ...opt('quote', quote) }]
      })
      if (posts.length === 0) return null
      return {
        type: 'x-post', author, posts,
        ...opt('timestamp', str(v.timestamp, 80)),
        ...opt('limit', int(v.limit, 1, 25_000)),
      }
    }
    case 'linkedin-post': {
      const author = repairSocialAuthor(v.author ?? v.user)
      const text = str(v.text ?? v.content ?? v.body, GENUI_LIMITS.maxLinkedInText)
      if (author === undefined || text === undefined) return null
      return {
        type: 'linkedin-post', author, text,
        ...opt('images', repairSocialImages(v.images ?? v.media)),
        ...opt('device', enu(v.device, LINKEDIN_DEVICES)),
        ...opt('timestamp', str(v.timestamp, 80)),
      }
    }
    case 'popover': {
      const label = str(v.label, 200)
      const content = str(v.content, GENUI_LIMITS.maxString)
      if (label === undefined || content === undefined) return null
      return {
        type: 'popover', label, content,
        ...opt('trigger', enu(v.trigger, POPOVER_TRIGGERS)),
        ...opt('placement', enu(v.placement, POPOVER_PLACEMENTS)),
      }
    }
    case 'choices': {
      const source = Array.isArray(v.items) ? v.items.slice(0, 8) : []
      const items = source.flatMap(value => {
        const item = obj(value)
        const label = str(item?.label, 120)
        if (item === undefined || label === undefined) return []
        const disabled = item.disabled === true
        return [{
          label,
          ...opt('hint', str(item.hint, 200)),
          ...opt('meta', str(item.meta, 40)),
          ...(item.recommended === true ? { recommended: true } : {}),
          ...(disabled ? { disabled: true } : {}),
          // A disabled option without a reason is a dead end; keep whatever the
          // model wrote so the reader can see WHY.
          ...opt('reason', str(item.reason, 200)),
        }]
      })
      if (items.length === 0) return null
      return {
        type: 'choices', items,
        ...opt('title', str(v.title, GENUI_LIMITS.maxString)),
        ...opt('prompt', str(v.prompt, 400)),
        ...opt('mode', enu(v.mode, CHOICE_MODES)),
        ...opt('submit', str(v.submit, 60)),
        ...opt('action', str(v.action, 200)),
        ...opt('max', int(v.max, 1, items.length)),
        ...opt('group', str(v.group, 60)),
        ...opt('explanation', str(v.explanation, GENUI_LIMITS.maxString)),
        // `answer` is an index OR a label; both are legal, so only the shape is
        // checked here and the grader resolves it against the item list.
        ...(typeof v.answer === 'number' || typeof v.answer === 'string' ? { answer: v.answer } : {}),
      }
    }
    case 'compare': {
      // A pair with one usable side is not a comparison: drop the node rather
      // than ship a lone image under a two-sided caption.
      const panel = (value: unknown): GenuiComparePanel | undefined => {
        const item = obj(value)
        const src = safeMediaSrc(item?.src)
        if (item === undefined || src === undefined) return undefined
        return {
          src,
          ...opt('label', str(item.label, 40)),
          ...opt('alt', str(item.alt, GENUI_LIMITS.maxString)),
          ...opt('caption', str(item.caption, GENUI_LIMITS.maxString)),
        }
      }
      const before = panel(v.before)
      const after = panel(v.after)
      if (before === undefined || after === undefined) return null
      return {
        type: 'compare', before, after,
        ...opt('title', str(v.title, GENUI_LIMITS.maxString)),
        ...opt('mode', enu(v.mode, COMPARE_MODES)),
        ...opt('height', int(v.height, 120, 640)),
      }
    }
    case 'col': {
      return {
        type: 'col',
        items: repairItems(v.items, ctx, depth + 1),
        ...opt('gap', num(v.gap, 0, 96)),
        ...opt('width', num(v.width, 1, 100)),
      }
    }
    case 'grid': {
      return { type: 'grid', cols: int(v.cols, 1, GENUI_LIMITS.maxGridCols) ?? 1, items: repairItems(v.items, ctx, depth + 1) }
    }
    case 'card': {
      return {
        type: 'card',
        items: repairItems(v.items, ctx, depth + 1),
        ...opt('eyebrow', str(v.eyebrow, 64)),
        ...opt('title', str(v.title, GENUI_LIMITS.maxString)),
        ...opt('tone', enu(v.tone, CARD_TONES)),
        ...opt('accent', color(v.accent)),
        ...opt('flat', v.flat === true ? true : undefined),
      }
    }
    case 'button': {
      const label = str(v.label, GENUI_LIMITS.maxString)
      if (label === undefined) return null
      return {
        type: 'button', label,
        ...opt('tone', enu(v.tone, BUTTON_TONES)),
        ...opt('full', v.full === true ? true : undefined),
        ...opt('small', v.small === true ? true : undefined),
        ...opt('icon', str(v.icon, 64)),
        ...opt('action', str(v.action, 200)),
      }
    }
    case 'input': {
      return {
        type: 'input',
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('placeholder', str(v.placeholder, GENUI_LIMITS.maxString)),
        ...opt('value', str(v.value, GENUI_LIMITS.maxString)),
        ...opt('inputType', enu(v.inputType, INPUT_TYPES)),
        ...opt('action', str(v.action, 200)),
        ...opt('id', str(v.id, 200)),
      }
    }
    case 'date-picker': {
      return {
        type: 'date-picker',
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('mode', enu(v.mode, DATE_PICKER_MODES)),
        ...opt('value', str(v.value, 21)),
        ...opt('min', str(v.min, 10)),
        ...opt('max', str(v.max, 10)),
        ...opt('id', str(v.id, 200)),
      }
    }
    case 'segmented-control': {
      const options = repairStrings(v.options, GENUI_LIMITS.maxOptions, GENUI_LIMITS.maxString)
      if (options === undefined) return null
      return {
        type: 'segmented-control', options,
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('value', str(v.value, GENUI_LIMITS.maxString)),
        ...opt('id', str(v.id, 200)),
        ...opt('action', str(v.action, 200)),
      }
    }
    case 'select': {
      const indices: number[] = []
      const options = repairStrings(v.options, GENUI_LIMITS.maxOptions, GENUI_LIMITS.maxString, indices)
      if (options === undefined) return null
      return {
        type: 'select', options,
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('action', str(v.action, 200)),
        ...opt('selected', repairOptionIndex(int(v.selected, 0, Array.isArray(v.options) ? v.options.length - 1 : 0), indices)),
        ...opt('id', str(v.id, 200)),
      }
    }
    case 'checkbox': {
      const label = str(v.label, GENUI_LIMITS.maxString)
      if (label === undefined) return null
      return {
        type: 'checkbox', label,
        ...opt('checked', v.checked === true ? true : undefined),
        ...opt('action', str(v.action, 200)),
        ...opt('group', str(v.group, 200)),
      }
    }
    case 'link': {
      const label = str(v.label, GENUI_LIMITS.maxString)
      if (label === undefined) return null
      const target = classifyLinkTarget(v.href)
      const href = target.type === 'external' ? target.href : target.type === 'file' ? String(v.href).trim() : undefined
      return { type: 'link', label, ...opt('href', href) }
    }
    case 'image': {
      const src = safeMediaSrc(v.src)
      if (src === undefined) return null
      return {
        type: 'image', src,
        ...opt('alt', str(v.alt, GENUI_LIMITS.maxString)),
        ...opt('caption', str(v.caption, GENUI_LIMITS.maxString)),
      }
    }
    case 'audio': {
      const src = safeMediaSrc(v.src)
      if (src === undefined) return null
      return {
        type: 'audio', src,
        ...opt('alt', str(v.alt, GENUI_LIMITS.maxString)),
        ...opt('loop', v.loop === true ? true : undefined),
      }
    }
    case 'video': {
      const src = safeMediaSrc(v.src)
      if (src === undefined) return null
      return {
        type: 'video', src,
        ...opt('alt', str(v.alt, GENUI_LIMITS.maxString)),
        ...opt('poster', safeMediaSrc(v.poster)),
        ...opt('loop', v.loop === true ? true : undefined),
        ...opt('muted', v.muted === true ? true : undefined),
        ...opt('aspectRatio', enu(v.aspectRatio, MEDIA_ASPECT_RATIOS)),
      }
    }
    case 'badge': {
      const label = str(v.label, GENUI_LIMITS.maxString) ?? str(v.text, GENUI_LIMITS.maxString) ?? str(v.value, GENUI_LIMITS.maxString)
      if (label === undefined) return null
      return { type: 'badge', label, ...opt('tone', enu(v.tone, BADGE_TONES)), ...opt('icon', str(v.icon, 64)) }
    }
    case 'hero': {
      const title = str(v.title, GENUI_LIMITS.maxString)
      if (title === undefined) return null
      return {
        type: 'hero', title,
        ...opt('subtitle', str(v.subtitle, GENUI_LIMITS.maxString)),
        ...opt('value', str(v.value, 128)),
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('delta', str(v.delta, 64)),
        ...opt('spark', sparkValues(v.spark)),
        ...opt('tone', enu(v.tone, HERO_TONES)),
      }
    }
    case 'stat': {
      const label = str(v.label, GENUI_LIMITS.maxString)
      const value = str(v.value, 128)
      if (label === undefined || value === undefined) return null
      return {
        type: 'stat', label, value,
        ...opt('delta', str(v.delta, 64)),
        ...opt('spark', sparkValues(v.spark)),
        ...opt('size', v.size === 'hero' ? 'hero' as const : undefined),
      }
    }
    case 'progress': {
      const value = num(v.value, 0, 100)
      if (value === undefined) return null
      return {
        type: 'progress', value,
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('valueLabel', str(v.valueLabel, 64)),
        ...opt('variant', enu(v.variant, PROGRESS_VARIANTS)),
        ...opt('target', num(v.target, 0, 100)),
      }
    }
    case 'divider': return { type: 'divider', ...opt('label', str(v.label, 64)) }
    case 'spacer': return { type: 'spacer' }
    case 'avatar': {
      const name = str(v.name, 64)
      if (name === undefined) return null
      return { type: 'avatar', name, ...opt('color', color(v.color)) }
    }
    case 'list': {
      const items = repairListItems(v.items, GENUI_LIMITS.maxListItems, ctx, depth + 1)
      if (items === undefined) return null
      return { type: 'list', items, ...opt('filter', str(v.filter, 64)) }
    }
    case 'table': {
      const prepared = prepareTableRows(v, count => { ctx.truncatedTableRows += count })
      if (prepared === null) return null
      const { columns, rows } = prepared
      // Optional per-column cell types; unknown entries degrade to 'text'.
      const rawTypes = Array.isArray(v.types) ? v.types : undefined
      const types = rawTypes === undefined
        ? undefined
        : columns.map((_c, i) => {
          const raw = rawTypes[i]
          return typeof raw === 'string' && (TABLE_CELL_TYPES as readonly string[]).includes(raw)
            ? raw as typeof TABLE_CELL_TYPES[number]
            : 'text'
        })
      // Master-detail payload: positionally aligned with `rows`. Entries that
      // repair to nothing stay null so the renderer never shows an empty
      // expander; extra entries beyond the row count are dropped.
      const rawDetails = Array.isArray(v.details) ? v.details : undefined
      const details = rawDetails === undefined
        ? undefined
        : rows.map((_row, i) => {
          if (!isTableDetailReachable({ columns, rows, types }, i)) return null
          const entry = repairItems(rawDetails[i], ctx, depth + 1)
          return entry.length === 0 ? null : entry
        })
      return {
        type: 'table', columns, rows,
        ...opt('types', types),
        ...opt('total', v.total === true ? true : undefined),
        ...opt('export', v.export === true ? true : undefined),
        ...opt('wrap', v.wrap === true ? true : undefined),
        ...opt('filter', str(v.filter, 64)),
        ...opt('filterColumn', int(v.filterColumn, 0, GENUI_LIMITS.maxTableCols - 1)),
        ...opt('sortField', str(v.sortField, 64)),
        ...opt('details', details !== undefined && details.some(d => d !== null) ? details : undefined),
      }
    }
    case 'chart': {
      const data = repairChartData(v.data, GENUI_LIMITS.maxChartPoints)
      const series = Array.isArray(v.series) ? repairSeries(v.series, GENUI_LIMITS.maxPlotSeries, GENUI_LIMITS.maxChartPoints) : undefined
      // `data` is required by the type but grouped bars may ship `series`
      // alone; a series-only chart gets an empty data array (the renderer
      // reads `series` in that case).
      if (data === undefined && series === undefined) return null
      return {
        type: 'chart', data: data ?? [],
        ...opt('kind', enu(v.kind, CHART_KINDS)),
        ...opt('series', series),
        ...opt('horizontal', v.horizontal === true ? true : undefined),
        ...opt('stacked', v.stacked === true ? true : undefined),
        ...opt('filter', str(v.filter, 64)),
        ...opt('palette', paletteValues(v.palette)),
      }
    }
    case 'tabs': {
      const tabs = repairTabs(v.tabs, ctx, depth)
      if (tabs === undefined) return null
      return { type: 'tabs', tabs }
    }
    case 'plot': {
      const series = repairPlotSeries(v.series, GENUI_LIMITS.maxPlotSeries)
      if (series === undefined) return null
      return {
        type: 'plot', series,
        ...opt('xMin', num(v.xMin, -1e6, 1e6)),
        ...opt('xMax', num(v.xMax, -1e6, 1e6)),
        ...opt('yMin', num(v.yMin, -1e9, 1e9)),
        ...opt('yMax', num(v.yMax, -1e9, 1e9)),
        ...opt('title', str(v.title, GENUI_LIMITS.maxString)),
      }
    }
    case 'callout': {
      const content = str(v.content, GENUI_LIMITS.maxString)
      if (content === undefined) return null
      return { type: 'callout', content, ...opt('tone', enu(v.tone, CALLOUT_TONES)), ...opt('title', str(v.title, GENUI_LIMITS.maxString)) }
    }
    case 'steps': {
      const steps = repairSteps(v.steps)
      if (steps === undefined) return null
      return { type: 'steps', steps, ...opt('current', int(v.current, 0, steps.length)) }
    }
    case 'keyvalue': {
      const pairs = repairPairs(v.pairs, GENUI_LIMITS.maxKeyValuePairs)
      if (pairs === undefined) return null
      return { type: 'keyvalue', pairs }
    }
    case 'diff': {
      const diffs = repairDiffs(v.diffs)
      if (diffs === undefined) return null
      return { type: 'diff', diffs }
    }
    case 'json': {
      // Any JSON value is acceptable as long as the JSON tree can draw it:
      // a deeper value overflows the block fingerprints (`JSON.stringify`) and
      // the tree recursion at render time, so drop the node here instead of
      // handing an unserializable payload to the renderer.
      if (!('value' in v) || jsonValueTooDeep(v.value, GENUI_LIMITS.maxJsonDepth)) return null
      return { type: 'json', value: v.value }
    }
    case 'code': {
      const code = str(v.code, GENUI_LIMITS.maxCode)
      if (code === undefined) return null
      return { type: 'code', code, ...opt('lang', str(v.lang, 64)) }
    }
    case 'radio': {
      const indices: number[] = []
      const options = repairStrings(v.options, GENUI_LIMITS.maxOptions, GENUI_LIMITS.maxString, indices)
      if (options === undefined) return null
      return {
        type: 'radio', options,
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('selected', repairOptionIndex(int(v.selected, 0, Array.isArray(v.options) ? v.options.length - 1 : 0), indices)),
        ...opt('action', str(v.action, 200)),
        ...opt('group', str(v.group, 200)),
        // answer: option index (number) or label (string); out-of-range
        // indices are DROPPED (clamping would silently grade against the
        // wrong option)
        ...opt('answer', typeof v.answer === 'number'
          ? repairOptionIndex(v.answer, indices)
          : typeof v.answer === 'string' ? v.answer.slice(0, 512) : undefined),
        ...opt('explanation', str(v.explanation, GENUI_LIMITS.maxString)),
      }
    }
    case 'submit': {
      const label = str(v.label, GENUI_LIMITS.maxString)
      // 本地判卷可以不设置 action；不满足判卷条件时，渲染器会禁用无 action 的按钮。
      const action = str(v.action, 200)
      if (label === undefined) return null
      return {
        type: 'submit', label,
        ...opt('action', action),
        ...opt('resetAction', str(v.resetAction, 200)),
        ...opt('groups', repairStrings(v.groups, GENUI_LIMITS.maxOptions, 200)),
      }
    }
    case 'switch': {
      const label = str(v.label, GENUI_LIMITS.maxString)
      if (label === undefined) return null
      return { type: 'switch', label, ...opt('checked', v.checked === true ? true : undefined), ...opt('action', str(v.action, 200)) }
    }
    case 'slider': {
      const min = num(v.min, -1e9, 1e9) ?? 0
      const max = num(v.max, -1e9, 1e9) ?? 100
      const lo = Math.min(min, max)
      const hi = Math.max(min, max)
      const step = num(v.step, 1e-9, Math.max(hi - lo, 1e-9))
      const value = num(v.value, lo, hi) ?? lo
      return {
        type: 'slider',
        min: lo,
        max: hi,
        ...opt('step', step),
        value,
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('action', str(v.action, 200)),
        ...opt('id', str(v.id, 200)),
      }
    }
    case 'textarea': {
      return {
        type: 'textarea',
        ...opt('label', str(v.label, GENUI_LIMITS.maxString)),
        ...opt('placeholder', str(v.placeholder, GENUI_LIMITS.maxString)),
        ...opt('rows', int(v.rows, 1, 30)),
        ...opt('value', str(v.value, GENUI_LIMITS.maxString)),
        ...opt('action', str(v.action, 200)),
        ...opt('id', str(v.id, 200)),
      }
    }
    case 'accordion': {
      const items = repairAccordion(v.items, ctx, depth)
      if (items === undefined) return null
      return { type: 'accordion', items }
    }
    case 'copy': {
      const text = str(v.text, GENUI_LIMITS.maxCode)
      if (text === undefined) return null
      return {
        type: 'copy', text, ...opt('label', str(v.label, 128)),
        ...opt('expandable', typeof v.expandable === 'boolean' ? v.expandable : undefined),
        ...opt('previewLines', int(v.previewLines, 0, GENUI_LIMITS.maxCopyPreviewLines)),
      }
    }
    case 'svg': {
      const code = v.code
      if (typeof code !== 'string' || code.length > GENUI_LIMITS.maxCode) return null
      return { type: 'svg', code, ...opt('title', str(v.title, GENUI_LIMITS.maxString)), ...opt('height', int(v.height, 100, 800)) }
    }
    case 'visual': {
      const html = v.html
      // Sandboxed HTML visual: keep the fragment verbatim while it is a
      // non-empty string within the code limit. A blank or oversized body has
      // nothing safe to draw, so drop the node here; validation reports why.
      if (typeof html !== 'string' || html.length > GENUI_LIMITS.maxCode || !html.trim()) return null
      return { type: 'visual', html, ...opt('title', str(v.title, GENUI_LIMITS.maxString)) }
    }
    case 'mermaid': {
      const code = str(v.code, GENUI_LIMITS.maxMermaid)
      if (code === undefined) return null
      return { type: 'mermaid', code }
    }
    case 'map': return repairMap(v)
    case 'scene3d': {
      const meshes = repairMeshes(v.meshes)
      if (meshes === undefined) return null
      return { type: 'scene3d', meshes, ...opt('title', str(v.title, GENUI_LIMITS.maxString)), ...opt('ambient', num(v.ambient, 0, 2)), ...opt('background', color(v.background)) }
    }
    case 'diagram': {
      const repaired = repairDiagram(v)
      return repaired
    }
    case 'timeline': {
      const items = repairTimeline(v.items, GENUI_LIMITS.maxTimelineItems)
      if (items === undefined) return null
      return { type: 'timeline', items }
    }
    case 'schedule': case 'gantt': return repairSchedule(v)
    case 'file-tree': {
      const items = repairTree(v.items, GENUI_LIMITS.maxListItems, ctx)
      if (items === undefined) return null
      return { type: 'file-tree', items }
    }
    case 'breadcrumb': {
      const items = repairStrings(v.items, GENUI_LIMITS.maxBreadcrumbItems, GENUI_LIMITS.maxString)
      if (items === undefined) return null
      return { type: 'breadcrumb', items }
    }
    case 'quiz': {
      const question = str(v.question, GENUI_LIMITS.maxString)
      const options = repairQuizOptions(v.options, v.answer)
      if (question === undefined || options === undefined) return null
      return {
        type: 'quiz', question, options,
        ...opt('explanation', str(v.explanation, GENUI_LIMITS.maxString)),
        ...opt('id', str(v.id, 200)),
        ...opt('action', str(v.action, 200)),
      }
    }
    case 'echart': {
      // Preset shorthand data/series reuse the chart repair helpers.
      const data = v.data !== undefined ? repairChartData(v.data, GENUI_LIMITS.maxChartPoints) : undefined
      const series = v.series !== undefined && Array.isArray(v.series)
        ? repairSeries(v.series, GENUI_LIMITS.maxPlotSeries, GENUI_LIMITS.maxChartPoints)
        : undefined
      // sankey / graph edges: `from`/`to` must be strings, `value` a number.
      const links = Array.isArray(v.links)
        ? v.links.slice(0, GENUI_LIMITS.maxChartPoints).flatMap(entry => {
          const e = obj(entry)
          const from = e === undefined ? undefined : str(e.from, 64)
          const to = e === undefined ? undefined : str(e.to, 64)
          if (from === undefined || to === undefined) return []
          return [{ from, to, ...opt('value', num(e!.value, 0, 1e9)) }]
        })
        : undefined
      // Full option: depth-bounded pass-through (the model writes the ECharts
      // option object; the guard walks it to cap nesting but does not
      // validate ECharts semantics — that is echarts' own job).
      const sanitized = v.option !== undefined
        ? sanitizeEChartOption(v.option, 0, { count: GENUI_LIMITS.maxEChartOptionNodes })
        : undefined
      // A chart option root is always a plain object; a scalar root is
      // invalid, so degrade to preset/data/series handling (option dropped).
      const option: Record<string, unknown> | undefined =
        sanitized === undefined || typeof sanitized !== 'object' || sanitized === null || Array.isArray(sanitized)
          ? undefined
          : sanitized as Record<string, unknown>
      // At least one of preset+data, links or option must be present.
      if (option === undefined && data === undefined && series === undefined
        && (links === undefined || links.length === 0)) return null
      return {
        type: 'echart',
        ...opt('title', str(v.title, GENUI_LIMITS.maxString)),
        ...opt('height', int(v.height, 100, 800)),
        ...opt('preset', enu(v.preset, ECHART_PRESETS)),
        ...opt('data', data),
        ...opt('series', series),
        ...opt('links', links !== undefined && links.length > 0 ? links : undefined),
        ...opt('palette', paletteValues(v.palette)),
        ...opt('option', option),
      }
    }
    default:
      return null
  }
}

function repairListItems(
  v: unknown,
  cap: number,
  ctx: RepairCtx,
  depth: number,
): GenuiList['items'] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: GenuiList['items'] = []
  for (const item of v) {
    if (out.length >= cap) {
      if (isRepairableListItem(item, depth)) ctx.truncatedListItems += 1
      continue
    }
    if (typeof item === 'string') {
      out.push(item.slice(0, GENUI_LIMITS.maxString))
      continue
    }
    const o = obj(item)
    if (o !== undefined && typeof o.type === 'string') {
      // Typed children are GenuiNodes: charge them against the shared node
      // budget (module header promise — exhausted budget elides remaining
      // siblings). Strings and {title,desc} objects are list-item shapes,
      // not nodes, so they never consume budget.
      if (ctx.remaining <= 0) break
      ctx.remaining -= 1
      const node = repairNode(o, ctx, depth)
      if (node !== null) out.push(node)
      continue
    }
    const title = o === undefined ? undefined : str(o.title, GENUI_LIMITS.maxString)
    if (title !== undefined) {
      out.push({ title, ...opt('desc', str(o?.desc, GENUI_LIMITS.maxString)) })
    }
  }
  return out
}

/** 判断超出列表上限的项目是否本可由 repair 保留。 */
export function isRepairableListItem(item: unknown, depth: number): boolean {
  if (typeof item === 'string') return true
  const o = obj(item)
  if (o === undefined) return false
  if (typeof o.type === 'string') {
    const ctx: RepairCtx = {
      remaining: GENUI_LIMITS.maxNodes,
      truncatedTableRows: 0,
      truncatedListItems: 0,
      truncatedFileTreeItems: 0,
    }
    return repairNode(o, ctx, depth) !== null
  }
  return str(o.title, GENUI_LIMITS.maxString) !== undefined
}

function repairTabs(v: unknown, ctx: RepairCtx, depth: number): Array<{ label: string; items: GenuiNode[] }> | undefined {
  if (!Array.isArray(v)) return undefined
  const out: Array<{ label: string; items: GenuiNode[] }> = []
  for (const tab of v) {
    if (out.length >= GENUI_LIMITS.maxTabs) break
    const o = obj(tab)
    const label = o === undefined ? undefined : str(o.label, 128)
    if (label === undefined || o === undefined) continue
    // `content` is accepted as an `items` alias (single component or array) —
    // models routinely emit tabs[].content and losing it empties every tab.
    const rawItems = o.items !== undefined ? o.items
      : o.content !== undefined ? (Array.isArray(o.content) ? o.content : [o.content])
      : undefined
    if (Array.isArray(rawItems)) out.push({ label, items: repairItems(rawItems, ctx, depth + 1) })
  }
  return out
}

function repairAccordion(v: unknown, ctx: RepairCtx, depth: number): Array<{ title: string; items: GenuiNode[] }> | undefined {
  if (!Array.isArray(v)) return undefined
  const out: Array<{ title: string; items: GenuiNode[] }> = []
  for (const item of v) {
    if (out.length >= GENUI_LIMITS.maxAccordionItems) break
    const o = obj(item)
    const title = o === undefined ? undefined : str(o.title, 256)
    if (title === undefined || o === undefined) continue
    out.push({ title, items: repairItems(o.items, ctx, depth + 1) })
  }
  return out
}

/**
 * Deterministically repair a raw spec value into a renderable GenuiSpec.
 * Returns null only when the root is not an object with an `items` array
 * (a bare component root is wrapped into a col first — the documented fence
 * vocabulary allows single-component bodies); every other defect is healed by
 * dropping/clamping/truncating. Idempotent: repairing a repaired spec is a
 * no-op.
 */
export function repairCanonicalGenuiSpec(
  value: unknown,
  ctx: RepairCtx = {
    remaining: GENUI_LIMITS.maxNodes,
    truncatedTableRows: 0,
    truncatedListItems: 0,
    truncatedFileTreeItems: 0,
  },
): GenuiSpec | null {
  const v = obj(value)
  if (v === undefined) return null
  // A bare component root (including data components whose `items` is their
  // record list — steps/list/timeline/…) wraps first; the wrapper is a plain
  // spec, so this recursion cannot wrap twice (issue #172).
  if (isComponentRoot(value)) {
    const wrapped = wrapSingleComponentRoot(value)
    if (wrapped === null) return null
    return repairCanonicalGenuiSpec(wrapped, ctx)
  }
  if (!Array.isArray(v.items)) return null
  return {
    ...opt('title', str(v.title, GENUI_LIMITS.maxString)),
    ...opt('gap', num(v.gap, 0, 96)),
    ...opt('panel', v.panel === true ? true : undefined),
    ...opt('append', v.append === true ? true : undefined),
    ...opt('computed', repairComputedFields(v.computed)),
    items: repairItems(v.items, ctx, 0),
  }
}

/**
 * Deterministically repair a raw spec into a renderable GenuiSpec.
 *
 * Alias normalization is performed before the existing resource, type, and
 * security repair rules. The result remains idempotent and keeps the legacy
 * public API used by the fence renderer and client components.
 *
 * @param value - Raw GenUI spec or bare component.
 * @returns Repaired canonical spec, or null for an invalid root.
 */
export function repairGenuiSpec(value: unknown): GenuiSpec | null {
  return repairCanonicalGenuiSpec(normalizeGenuiSpec(value).value)
}
