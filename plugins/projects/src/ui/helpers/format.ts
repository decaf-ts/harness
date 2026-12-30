/**
 * @module harness-projects/ui/helpers/format
 * @description Money and relative time of the projects page.
 */
import type { ProjectMoney } from '@decaf-ts/harness/shared';

/**
 * @description Writes one amount in its currency, in the given language
 * @param {number} amount - the amount.
 * @param {string} currency - ISO currency code.
 * @param {string} language - language tag of the current UI.
 * @return {string} the formatted amount; falls back to `code amount` when the formatter refuses the currency.
 * @function formatAmount
 */
function formatAmount(amount: number, currency: string, language: string): string {
  try {
    return new Intl.NumberFormat(language || undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/**
 * @description Writes the amounts of a project or of a total
 * @summary Amounts of two currencies are never added: they are written one after the other, joined by
 * ` + `. With `priceUnknown` the given unknown-price text follows after ` · ` (or stands alone when
 * there is no amount).
 * @param {readonly ProjectMoney[]} amounts - the amounts, one per currency.
 * @param {string} language - language tag of the current UI.
 * @param {boolean} [priceUnknown=false] - whether some calls had no known price.
 * @param {string} [unknownText=''] - translated text of the unknown price.
 * @return {string} the formatted money line.
 * @function formatMoney
 */
export function formatMoney(
  amounts: readonly ProjectMoney[],
  language: string,
  priceUnknown = false,
  unknownText = ''
): string {
  const written = amounts
    .map((entry) => formatAmount(entry.amount, entry.currency, language))
    .join(' + ');
  if (!priceUnknown || !unknownText) return written;
  return written ? `${written} · ${unknownText}` : unknownText;
}

/**
 * @description Writes a moment relative to now, in the given language
 * @param {number} at - the moment, in epoch milliseconds.
 * @param {number} now - the reference moment, in epoch milliseconds.
 * @param {string} language - language tag of the current UI.
 * @return {string} the relative text (`2 minutes ago`, `yesterday`, ...).
 * @function ago
 */
export function ago(at: number, now: number, language: string): string {
  const seconds = Math.round((at - now) / 1000);
  const abs = Math.abs(seconds);
  const format = new Intl.RelativeTimeFormat(language || undefined, { numeric: 'auto' });
  if (abs >= 86400) return format.format(Math.round(seconds / 86400), 'day');
  if (abs >= 3600) return format.format(Math.round(seconds / 3600), 'hour');
  if (abs >= 60) return format.format(Math.round(seconds / 60), 'minute');
  return format.format(seconds, 'second');
}
