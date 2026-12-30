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

/**
 * @description The local month of a date
 * @param {Date} date - the date.
 * @return {string} the month as `YYYY-MM`.
 * @function monthOf
 */
export function monthOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * @description The last months up to a date, the newest first
 * @param {number} count - how many months.
 * @param {Date} [now] - the month shown first; the present one when absent.
 * @return {string[]} the months as `YYYY-MM`, the newest first.
 * @function recentMonths
 */
export function recentMonths(count: number, now: Date = new Date()): string[] {
  const months: string[] = [];
  for (let back = 0; back < count; back++) {
    months.push(monthOf(new Date(now.getFullYear(), now.getMonth() - back, 1)));
  }
  return months;
}

/**
 * @description A `YYYY-MM` month named in the language of the page, with its year
 * @param {string} month - the month as `YYYY-MM`.
 * @param {string} [locale] - language of the name; the browser one when absent.
 * @return {string} the month and the year, or the month as it was given when it is not one.
 * @function monthLabel
 */
export function monthLabel(month: string, locale?: string): string {
  const parts = /^(\d{4})-(\d{2})$/.exec(month);
  if (!parts) return month;
  const date = new Date(Number(parts[1]), Number(parts[2]) - 1, 1);
  try {
    return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(date);
  } catch {
    return month;
  }
}
