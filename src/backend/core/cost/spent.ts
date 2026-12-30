import type { CostRow } from "./CostRow";
import { dayRange, localDay } from "./days";

/** Period of a spend sum: the present local month or day. */
export type SpendPeriod = "month" | "day";

/**
 * @description What calls a spend sum includes
 * @summary Absent fields match every call. A `projectId` filters by the
 * project of the call. With `runId`, the calls of that run count whatever
 * their day: a run is not cut by the month.
 * @interface SpendFilter
 * @category Cost
 */
export interface SpendFilter {
  projectId?: string;
  provider?: string;
  agentId?: string;
  runId?: string;
}

/**
 * @description Calls added up by currency
 * @summary `amounts` has one amount for each currency, in capitals; amounts of
 * two currencies are never added. A call with no full known price counts in
 * `callsWithoutPrice`; what is known of it is still in `amounts`.
 * @interface SpendSum
 * @category Cost
 */
export interface SpendSum {
  /** One amount for each currency, in capitals. */
  amounts: Record<string, number>;
  calls: number;
  /** Calls with no full known price; what is known of them is in `amounts`. */
  callsWithoutPrice: number;
}

/** First and last day of the local month that holds an instant, `YYYY-MM-DD`. */
function monthDays(now: number): { from: string; to: string } {
  const today = localDay(now);
  const date = new Date(now);
  const last = new Date(
    date.getFullYear(),
    date.getMonth() + 1,
    0
  ).getDate();
  return {
    from: `${today.slice(0, 7)}-01`,
    to: `${today.slice(0, 7)}-${String(last).padStart(2, "0")}`,
  };
}

/**
 * @description Adds the calls of the present local month, or day, that pass the filter
 * @summary The bounds of the period come once from {@link dayRange}; each row is
 * compared by its `createdAt`, so no date is made for a row. A row with a
 * `runId` filter is not limited by the period. Currencies are kept apart, in
 * capitals; a row with `priceKnown` false counts in `callsWithoutPrice` and
 * what it reports as cost is still added.
 * @param {readonly CostRow[]} rows - the calls to look at.
 * @param {SpendFilter} filter - project, provider, agent or run to keep.
 * @param {SpendPeriod} period - the present local month or day.
 * @param {number} now - the instant whose local month or day is the period.
 * @return {SpendSum} the amounts by currency and the call counts.
 * @function spentIn
 * @category Cost
 */
export function spentIn(
  rows: readonly CostRow[],
  filter: SpendFilter,
  period: SpendPeriod,
  now: number
): SpendSum {
  const sum: SpendSum = { amounts: {}, calls: 0, callsWithoutPrice: 0 };
  let range: { start: number; end: number } | undefined;
  if (!filter.runId) {
    const today = localDay(now);
    const days =
      period === "day"
        ? { from: today, to: today }
        : monthDays(now);
    range = dayRange(days.from, days.to);
  }
  for (const row of rows) {
    if (
      range &&
      !(
        row.createdAt >= range.start &&
        row.createdAt < range.end
      )
    ) {
      continue;
    }
    if (filter.projectId && row.projectId !== filter.projectId) continue;
    if (filter.provider && row.provider !== filter.provider) continue;
    if (filter.agentId && row.agentId !== filter.agentId) continue;
    if (filter.runId && row.runId !== filter.runId) continue;
    sum.calls += 1;
    const amount = Number.isFinite(row.totalCost) ? row.totalCost : 0;
    const currency = (row.currency || "USD").toUpperCase();
    if (row.priceKnown === false) {
      sum.callsWithoutPrice += 1;
      if (amount > 0) {
        sum.amounts[currency] = (sum.amounts[currency] ?? 0) + amount;
      }
    } else {
      sum.amounts[currency] = (sum.amounts[currency] ?? 0) + amount;
    }
  }
  return sum;
}
