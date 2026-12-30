/**
 * @module harness-usage/ui/helpers/format
 * @description Numbers, money and dates of the usage screens, in the locale of the browser.
 */

/**
 * @description Format a count
 * @param {number} value - the count; one that is not finite shows as 0.
 * @return {string} the count.
 * @function formatCount
 */
export function formatCount(value: number): string {
  return new Intl.NumberFormat().format(Number.isFinite(value) ? value : 0);
}

/**
 * @description Format an amount
 * @param {number} value - the amount; one that is not finite shows as 0.
 * @param {string} currency - ISO code of the currency; USD when empty.
 * @return {string} the amount, as `amount code` for a currency the browser does not know.
 * @function formatMoney
 */
export function formatMoney(value: number, currency: string): string {
  const amount = Number.isFinite(value) ? value : 0;
  const code = currency || "USD";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: code }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${code}`;
  }
}

/**
 * @description Format a moment with its date and time
 * @param {number|string|Date} value - the moment.
 * @return {string} the date and time, or a dash when the value is not a date.
 * @function formatTimestamp
 */
export function formatTimestamp(value: number | string | Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
