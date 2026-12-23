/**
 * @module harness-usage/ui/helpers/period
 * @description Days as the cost routes take them.
 */

/**
 * @description The local day of a date
 * @param {Date} date - the date.
 * @return {string} the day as `YYYY-MM-DD`; never through UTC, which is already tomorrow in the evening of the west.
 * @function dayOf
 */
export function dayOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * @description The last days, today included
 * @param {number} days - how many.
 * @param {Date} [now] - today.
 * @return {{ from: string, to: string }} first and last day.
 * @function lastDays
 */
export function lastDays(days: number, now: Date = new Date()): { from: string; to: string } {
  return { from: dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1)), to: dayOf(now) };
}
