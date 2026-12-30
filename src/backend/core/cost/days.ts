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

/**
 * @description Model calls equal in day, project, task, agent, provider, model, currency and known price, added up
 * @summary In the shape of one call, with a `calls` count. Amounts of two currencies are never added, and a
 * call with an unknown price is never added to one with a known price.
 * @interface CostGroup
 * @category Cost
 */
export interface CostGroup
  extends Pick<
    CostRow,
    | "projectId"
    | "taskId"
    | "agentId"
    | "provider"
    | "model"
    | "currency"
    | "priceKnown"
    | "inputTokens"
    | "outputTokens"
    | "totalCost"
  > {
  readonly calls: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  /**
   * Money the cache saved on the calls of the group, in the currency of the group.
   * Only calls whose price snapshot has both the input and the cache-read rate count, never under 0.
   */
  readonly cacheSaved: number;
  /** Moment of the last call of the group: the day the screens put it in. */
  readonly createdAt: number;
}

/** The group being added up, with its fields writable. */
interface CostGroupAccumulator {
  projectId?: string;
  taskId?: string;
  agentId?: string;
  provider: string;
  model: string;
  currency: string;
  priceKnown: boolean;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  cacheSaved: number;
  totalCost: number;
  calls: number;
  createdAt: number;
}

/** Money the cache saved on one call, from its price snapshot; 0 when a rate is missing. */
function cacheSavedOf(row: CostRow): number {
  const snapshot = row.priceSnapshot;
  if (!snapshot) return 0;
  const input = snapshot["inputPerMillion"];
  const cacheRead = snapshot["cacheReadPerMillion"];
  if (typeof input !== "number" || typeof cacheRead !== "number") return 0;
  if (!Number.isFinite(input) || !Number.isFinite(cacheRead)) return 0;
  return Math.max(0, ((row.cacheReadTokens ?? 0) * (input - cacheRead)) / 1_000_000);
}

/**
 * @description Add the calls that are equal where the screens group them
 * @summary One group for each day of the server, project, task, agent, provider, model, currency and known
 * price; the key is those eight values as JSON, so two names can never mix. A row without `priceKnown`
 * counts as known. The groups keep the order in which each first appears in `rows`.
 * @param {CostRow[]} rows - the calls, in any order.
 * @return {CostGroup[]} the groups, each in the shape of one call with `calls`.
 * @function foldGroups
 * @category Cost
 */
export function foldGroups(rows: CostRow[]): CostGroup[] {
  const groups = new Map<string, CostGroupAccumulator>();
  for (const row of rows) {
    const priceKnown = row.priceKnown !== false;
    const key = JSON.stringify([
      localDay(row.createdAt),
      row.projectId,
      row.taskId,
      row.agentId,
      row.provider,
      row.model,
      row.currency,
      priceKnown,
    ]);
    const current = groups.get(key);
    if (current) {
      current.calls += 1;
      current.inputTokens += row.inputTokens;
      current.outputTokens += row.outputTokens;
      current.cacheReadTokens += row.cacheReadTokens ?? 0;
      current.cacheWriteTokens += row.cacheWriteTokens ?? 0;
      current.cacheSaved += cacheSavedOf(row);
      current.totalCost += row.totalCost;
      current.createdAt = Math.max(current.createdAt, row.createdAt);
    } else {
      groups.set(key, {
        projectId: row.projectId,
        taskId: row.taskId,
        agentId: row.agentId,
        provider: row.provider,
        model: row.model,
        currency: row.currency,
        priceKnown,
        inputTokens: row.inputTokens,
        outputTokens: row.outputTokens,
        cacheReadTokens: row.cacheReadTokens ?? 0,
        cacheWriteTokens: row.cacheWriteTokens ?? 0,
        cacheSaved: cacheSavedOf(row),
        totalCost: row.totalCost,
        calls: 1,
        createdAt: row.createdAt,
      });
    }
  }
  return [...groups.values()];
}
