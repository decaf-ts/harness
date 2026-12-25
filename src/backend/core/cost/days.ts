import type { CostRow } from "./CostRow";

/**
 * @description Model calls of one day of the server
 * @summary `cost` has one amount for each currency, as amounts of two currencies are never added.
 * A call without a full known price counts in `callsWithoutPrice`; its known part is still added
 * to `cost`, while a wholly unknown call adds no amount and creates no currency entry.
 * @interface CostDay
 * @category Cost
 */
export interface CostDay {
  /** Local day of the server, `YYYY-MM-DD`. */
  day: string;
  calls: number;
  callsWithoutPrice: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cost: Record<string, number>;
}

/**
 * @description Local day of the server that holds an instant
 * @param {number} at - epoch milliseconds.
 * @return {string} the day, `YYYY-MM-DD`.
 * @function localDay
 * @category Cost
 */
export function localDay(at: number): string {
  const date = new Date(at);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Local midnight of a `YYYY-MM-DD` day plus `offset` days; `undefined` when the day does not exist. */
function midnight(day: unknown, offset = 0): number | undefined {
  if (typeof day !== "string") return undefined;
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!parts) return undefined;
  const [year, month, date] = parts.slice(1).map(Number);
  if (localDay(new Date(year, month - 1, date).getTime()) !== day) return undefined;
  return new Date(year, month - 1, date + offset).getTime();
}

/**
 * @description Instants between two local days, both included
 * @param {unknown} from - first day, `YYYY-MM-DD`.
 * @param {unknown} to - last day, `YYYY-MM-DD`.
 * @return {{ start: number, end: number } | undefined} from `start`, before `end`, or `undefined`
 * when one of the days is not real or `from` is after `to`.
 * @function dayRange
 * @category Cost
 */
export function dayRange(
  from: unknown,
  to: unknown
): { start: number; end: number } | undefined {
  const start = midnight(from);
  const end = midnight(to, 1);
  return start === undefined || end === undefined || start >= end
    ? undefined
    : { start, end };
}

/**
 * @description Add the calls of each day
 * @param {CostRow[]} rows - the calls, in any order.
 * @return {CostDay[]} the days that have calls, the oldest first.
 * @function foldDays
 * @category Cost
 */
export function foldDays(rows: CostRow[]): CostDay[] {
  const days = new Map<string, CostDay>();
  for (const row of rows) {
    const day = localDay(row.createdAt);
    let total = days.get(day);
    if (!total) {
      total = {
        day,
        calls: 0,
        callsWithoutPrice: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cost: {},
      };
      days.set(day, total);
    }
    total.calls += 1;
    total.inputTokens += row.inputTokens;
    total.outputTokens += row.outputTokens;
    total.cacheReadTokens += row.cacheReadTokens ?? 0;
    total.cacheWriteTokens += row.cacheWriteTokens ?? 0;
    if (row.priceKnown) {
      total.cost[row.currency] = (total.cost[row.currency] ?? 0) + row.totalCost;
    } else {
      total.callsWithoutPrice += 1;
      if (row.totalCost > 0) {
        total.cost[row.currency] = (total.cost[row.currency] ?? 0) + row.totalCost;
      }
    }
  }
  return [...days.values()].sort((left, right) => left.day.localeCompare(right.day));
}
