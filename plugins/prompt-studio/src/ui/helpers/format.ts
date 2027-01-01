/**
 * @module harness-prompt-studio/ui/helpers/format
 * @description Money, time, duration and token figures of Prompt Studio.
 */

/** One amount in its currency, with its numbers. */
export interface PromptStudioCost {
  readonly currency: string;
  readonly amount: number;
}

/**
 * @description Writes one amount in its currency
 * @param {number} amount - the amount.
 * @param {string} currency - ISO currency code.
 * @param {string} [language] - language tag of the current UI.
 * @return {string} the formatted amount; falls back to `code amount` when the formatter refuses the currency.
 * @function formatPromptStudioMoney
 */
export function formatPromptStudioMoney(amount: number, currency: string, language = ""): string {
  try {
    return new Intl.NumberFormat(language || undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(4)}`;
  }
}

/**
 * @description Writes an estimated amount with enough digits to keep its tiny fractions
 * @param {number} amount - the amount.
 * @param {string} currency - ISO currency code.
 * @param {string} [language] - language tag of the current UI.
 * @return {string} the formatted amount; falls back to `code amount` when the formatter refuses the currency.
 * @function formatPromptStudioEstimate
 */
export function formatPromptStudioEstimate(amount: number, currency: string, language = ""): string {
  try {
    return new Intl.NumberFormat(language || undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(6)}`;
  }
}

/**
 * @description Writes a moment relative to now
 * @param {number} at - the moment, in epoch milliseconds.
 * @param {number} now - the reference moment, in epoch milliseconds.
 * @param {string} [language] - language tag of the current UI.
 * @return {string} the relative text (`2 minutes ago`, `yesterday`, ...).
 * @function promptStudioAgo
 */
export function promptStudioAgo(at: number, now: number, language = ""): string {
  const seconds = Math.round((at - now) / 1000);
  const abs = Math.abs(seconds);
  const format = new Intl.RelativeTimeFormat(language || undefined, { numeric: "auto" });
  if (abs >= 86400) return format.format(Math.round(seconds / 86400), "day");
  if (abs >= 3600) return format.format(Math.round(seconds / 3600), "hour");
  if (abs >= 60) return format.format(Math.round(seconds / 60), "minute");
  return format.format(seconds, "second");
}

/**
 * @description Writes a day
 * @param {number} at - the moment, in epoch milliseconds.
 * @param {string} [language] - language tag of the current UI.
 * @return {string} the date text.
 * @function promptStudioDate
 */
export function promptStudioDate(at: number, language = ""): string {
  try {
    return new Intl.DateTimeFormat(language || undefined, { dateStyle: "medium" }).format(new Date(at));
  } catch {
    return new Date(at).toISOString().slice(0, 10);
  }
}

/**
 * @description Writes a duration in milliseconds
 * @param {number} ms - the duration.
 * @return {string} seconds with one decimal, or milliseconds below one second.
 * @function promptStudioDuration
 */
export function promptStudioDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0 ms";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

/**
 * @description Writes output tokens per second
 * @param {number} outputTokens - tokens answered.
 * @param {number} durationMs - duration of the call.
 * @return {string | null} the rate, or `null` when it cannot be told.
 * @function promptStudioTokensPerSecond
 */
export function promptStudioTokensPerSecond(
  outputTokens: number,
  durationMs: number
): string | null {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
  const rate = outputTokens / (durationMs / 1000);
  return Number.isFinite(rate) ? rate.toFixed(1) : null;
}

/**
 * @description Adds the costs of the completions by currency
 * @param {readonly {cost?: number; currency?: string; priceKnown?: boolean}[]} rows - completion rows.
 * @return {PromptStudioCost[]} one amount per currency, sorted by currency.
 * @function promptStudioCosts
 */
export function promptStudioCosts(
  rows: readonly { cost?: number; currency?: string; priceKnown?: boolean }[]
): PromptStudioCost[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.priceKnown === false || typeof row.cost !== "number" || !row.currency) continue;
    totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.cost);
  }
  return [...totals.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, amount]) => ({ currency, amount }));
}
