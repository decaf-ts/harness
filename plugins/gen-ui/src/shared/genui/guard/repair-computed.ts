import type { GenuiComputed, GenuiComputedFormat, GenuiComputedRef } from "../spec";
import { GENUI_LIMITS } from "../runtime/limits";
import { enu, int, obj, opt, str } from "../runtime/value-utils";
import { SAFE_MATH_LIMITS } from "../safe-math";

export function repairComputedFields(value: unknown): GenuiComputed[] | undefined {
  if (!Array.isArray(value)) return undefined
  const output: GenuiComputed[] = []
  for (const entry of value.slice(0, GENUI_LIMITS.maxComputedFields)) {
    const item = obj(entry)
    const id = item !== undefined && typeof item.id === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(item.id)
      ? item.id
      : undefined
    const expr = item === undefined ? undefined : str(item.expr, SAFE_MATH_LIMITS.maxExpressionLength)
    if (id === undefined || expr === undefined || item === undefined
      || typeof item.expr !== 'string' || item.expr.length > SAFE_MATH_LIMITS.maxExpressionLength) continue
    const rawFormat = obj(item.format)
    let format: GenuiComputedFormat | undefined
    if (rawFormat !== undefined) {
      const style = enu(rawFormat.style, ['decimal', 'currency', 'percent'] as const) ?? 'decimal'
      const currency = typeof rawFormat.currency === 'string' && /^[A-Z]{3}$/.test(rawFormat.currency)
        ? rawFormat.currency
        : undefined
      const locale = typeof rawFormat.locale === 'string' && isValidComputedLocale(rawFormat.locale)
        ? rawFormat.locale.slice(0, 35)
        : undefined
      const minimumFractionDigits = int(rawFormat.minimumFractionDigits, 0, 12)
      const maximumFractionDigits = int(rawFormat.maximumFractionDigits, 0, 12)
      if ((style !== 'currency' || currency !== undefined)
        && (minimumFractionDigits === undefined || maximumFractionDigits === undefined || minimumFractionDigits <= maximumFractionDigits)) {
        format = {
          style,
          ...opt('currency', currency),
          ...opt('locale', locale),
          ...opt('minimumFractionDigits', minimumFractionDigits),
          ...opt('maximumFractionDigits', maximumFractionDigits),
        }
      }
    }
    output.push({ id, expr, ...opt('format', format) })
  }
  return output
}

/** 检查 locale 标签是否符合 Intl 的语言标签规则。 */
export function isValidComputedLocale(locale: string): boolean {
  if (locale.length > 35) return false
  try {
    return Intl.getCanonicalLocales(locale).length === 1
  } catch {
    return false
  }
}

export function repairComputedRef(value: unknown): GenuiComputedRef | undefined {
  const reference = obj(value)
  if (reference === undefined || Object.keys(reference).length !== 1) return undefined
  const id = reference.$computed
  return typeof id === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(id) ? { $computed: id } : undefined
}
