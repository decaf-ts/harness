/**
 * @description Validate that an ISO date is a real calendar date
 * @summary Requires `YYYY-MM-DD` and round-trips through `Date` to reject
 * values such as `2026-02-31`. Year zero is rejected because native date inputs
 * cannot display it, even though `Date` accepts it.
 * @param {unknown} value Candidate date string.
 * @returns {boolean} `true` when the value is a valid ISO calendar date.
 * @function
 * @memberOf module:harness-genui
 */
export function isIsoDate(value: unknown): value is string {
  // Native date inputs cannot display year zero, even though Date accepts it.
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

/**
 * @description Validate a date-picker value against its mode and bounds
 * @summary `single` expects one ISO date and `range` expects `start/end` with
 * `start <= end`; every date must lie within the optional `min`/`max` bounds
 * (which must themselves be valid ISO dates).
 * @param {string} value The picker value.
 * @param {"single"|"range"} mode The picker mode.
 * @param {string} [min] Earliest permitted date.
 * @param {string} [max] Latest permitted date.
 * @returns {boolean} `true` when the value is complete, ordered, and in range.
 * @function
 * @memberOf module:harness-genui
 */
export function isDatePickerValueValid(
  value: string,
  mode: 'single' | 'range',
  min?: string,
  max?: string,
): boolean {
  const dates = value.split('/')
  if (dates.length !== (mode === 'range' ? 2 : 1) || !dates.every(isIsoDate)) return false
  const [start, end] = dates as [string, string?]
  if (end !== undefined && start > end) return false
  if (min !== undefined && (!isIsoDate(min) || dates.some(date => date < min))) return false
  if (max !== undefined && (!isIsoDate(max) || dates.some(date => date > max))) return false
  return true
}
