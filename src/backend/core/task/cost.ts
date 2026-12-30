import type { CostRow } from "../cost/CostRow";
import type { CostLine, CostProjection } from "../../../shared/tasks/cost";
import { descendantsOf } from "./graph";
import type { TaskView } from "./types";

export type { CostLine, CostProjection };

/** Window of finished tasks that feed an estimate, in milliseconds. */
const PROJECTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * @description Add up the calls of one or more cost rows
 * @summary Input, output and cache tokens and the call count are summed for
 * every row. Two currencies are never summed: `cost` keeps the first currency
 * and `priceKnown` is false. A row with `priceKnown` false makes `priceKnown`
 * false too; its cost of zero is kept as the row reports it.
 * @param {readonly CostRow[]} rows - the calls to add up.
 * @return {CostLine} the added tokens, calls, cost and currency.
 * @function sumCost
 * @category Tasks
 */
export function sumCost(rows: readonly CostRow[]): CostLine {
  const line: CostLine = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    calls: 0,
    cost: 0,
    priceKnown: true,
  };
  if (!rows.length) return line;
  const firstCurrency = rows[0].currency || "USD";
  line.currency = firstCurrency;
  for (const row of rows) {
    line.inputTokens += row.inputTokens ?? 0;
    line.outputTokens += row.outputTokens ?? 0;
    line.cacheReadTokens += row.cacheReadTokens ?? 0;
    line.cacheWriteTokens += row.cacheWriteTokens ?? 0;
    line.calls += 1;
    if (row.priceKnown === false) line.priceKnown = false;
    const currency = row.currency || "USD";
    if (currency === firstCurrency) {
      line.cost += Number.isFinite(row.totalCost) ? row.totalCost : 0;
    } else {
      line.priceKnown = false;
    }
  }
  return line;
}

/**
 * @description Task a cost row was spent on, or `undefined`
 * @summary The `taskId` of the row when that task exists (the reviews have it
 * too). Else a task with the `sessionId` of the row and no `runId`, which is
 * the main task of a lead: of several in one conversation, the last one created
 * before the row, and the first one when all are later. Else nothing.
 * @param {CostRow} row - the cost row.
 * @param {readonly TaskView[]} tasks - every task known.
 * @return {string | undefined} the id of the task, or `undefined`.
 * @function taskOfRow
 * @category Tasks
 */
export function taskOfRow(
  row: CostRow,
  tasks: readonly TaskView[]
): string | undefined {
  if (row.taskId && tasks.some((task) => task.id === row.taskId)) {
    return row.taskId;
  }
  if (!row.sessionId) return undefined;
  const main = tasks
    .filter((task) => task.sessionId === row.sessionId && !task.runId)
    .sort(
      (left, right) =>
        left.createdAt - right.createdAt || left.id.localeCompare(right.id)
    );
  if (!main.length) return undefined;
  const before = main.filter((task) => task.createdAt <= row.createdAt);
  if (before.length) return before[before.length - 1].id;
  return main[0].id;
}

/**
 * @description The cost rows of a task and of every task below it
 * @summary A row belongs to a task by {@link taskOfRow}, so the rows of the
 * lead count in its main task and the rows of the reviews count in theirs.
 * @param {string} taskId - the task at the top of the tree.
 * @param {readonly CostRow[]} rows - the cost rows.
 * @param {readonly TaskView[]} tasks - every task known.
 * @return {CostRow[]} the rows of the task and of its descendants.
 * @function rowsOfTree
 * @category Tasks
 */
export function rowsOfTree(
  taskId: string,
  rows: readonly CostRow[],
  tasks: readonly TaskView[]
): CostRow[] {
  const ids = new Set<string>([
    taskId,
    ...descendantsOf(tasks, taskId).map((task) => task.id),
  ]);
  return rows.filter((row) => {
    const task = taskOfRow(row, tasks);
    return task !== undefined && ids.has(task);
  });
}

function ownRowsOf(
  taskId: string,
  rows: readonly CostRow[],
  tasks: readonly TaskView[]
): CostRow[] {
  return rows.filter((row) => taskOfRow(row, tasks) === taskId);
}

function currencyOf(rows: readonly CostRow[]): string | undefined {
  if (!rows.length) return undefined;
  return rows[0].currency || "USD";
}

/**
 * @description About what the work at and below a task costs in the end
 * @summary `spent` is the cost of the branch's rows. For each agent, the mean
 * of what its tasks marked `done` in the last 30 days cost (their own rows,
 * only the ones whose price and currency are known); each open task of the
 * branch whose agent has a mean adds the mean less what it already spent,
 * never under 0. No model is called and nothing is estimated beyond those
 * means. A branch with no open task is known and spends nothing more; a branch
 * with open tasks and no mean to compare with, or with two currencies, is not
 * known.
 * @param {string} taskId - the task at the top of the branch.
 * @param {readonly TaskView[]} tasks - every task known.
 * @param {readonly CostRow[]} rows - the cost rows.
 * @param {number} now - current time, for the 30-day window.
 * @return {CostProjection} the spent amount, what is left, the currency and the counts.
 * @function projectCost
 * @category Tasks
 */
export function projectCost(
  taskId: string,
  tasks: readonly TaskView[],
  rows: readonly CostRow[],
  now: number
): CostProjection {
  const spentRows = rowsOfTree(taskId, rows, tasks);
  const spent = sumCost(spentRows).cost;
  const spentCurrency = currencyOf(spentRows);
  const openIds = new Set<string>([
    taskId,
    ...descendantsOf(tasks, taskId).map((task) => task.id),
  ]);
  const open = tasks.filter(
    (task) =>
      openIds.has(task.id) &&
      task.status !== "done" &&
      task.status !== "cancelled"
  );
  if (!open.length) {
    return {
      known: true,
      spent,
      left: 0,
      ...(spentCurrency ? { currency: spentCurrency } : {}),
      counted: 0,
      uncounted: 0,
    };
  }
  const usedRows: CostRow[] = [...spentRows];
  const means = new Map<string, { sum: number; count: number }>();
  for (const task of tasks) {
    if (task.status !== "done" || !task.agentProfileId) continue;
    if ((task.finished?.at ?? task.updatedAt) < now - PROJECTION_WINDOW_MS) {
      continue;
    }
    const own = ownRowsOf(task.id, rows, tasks);
    if (!own.length) continue;
    const line = sumCost(own);
    if (!line.priceKnown) continue;
    usedRows.push(...own);
    const entry = means.get(task.agentProfileId) ?? { sum: 0, count: 0 };
    entry.sum += line.cost;
    entry.count += 1;
    means.set(task.agentProfileId, entry);
  }
  let left = 0;
  let counted = 0;
  let uncounted = 0;
  for (const task of open) {
    const mean = task.agentProfileId
      ? means.get(task.agentProfileId)
      : undefined;
    if (!mean) {
      uncounted += 1;
      continue;
    }
    const spentHere = sumCost(ownRowsOf(task.id, rows, tasks)).cost;
    left += Math.max(0, mean.sum / mean.count - spentHere);
    counted += 1;
  }
  const currencies = new Set(
    usedRows.map((row) => row.currency || "USD")
  );
  const known = counted > 0 && currencies.size <= 1;
  const currency =
    currencies.size === 1 ? [...currencies][0] : spentCurrency;
  return {
    known,
    spent,
    ...(known ? { left } : {}),
    ...(known && currency ? { currency } : {}),
    counted,
    uncounted,
  };
}

/**
 * @description Add up the projections of the branches of a graph
 * @summary The sums of the spent amounts and the counts; `known` is false
 * when one branch is not known or when the branches have two currencies, and
 * then no `left` is given. No branch spends nothing more and is known.
 * @param {readonly CostProjection[]} items - the projections to add up.
 * @return {CostProjection} the projection of the whole graph.
 * @function sumProjections
 * @category Tasks
 */
export function sumProjections(
  items: readonly CostProjection[]
): CostProjection {
  if (!items.length) {
    return { known: true, spent: 0, left: 0, counted: 0, uncounted: 0 };
  }
  const spent = items.reduce((sum, item) => sum + item.spent, 0);
  const counted = items.reduce((sum, item) => sum + item.counted, 0);
  const uncounted = items.reduce((sum, item) => sum + item.uncounted, 0);
  const currencies = new Set(
    items
      .map((item) => item.currency)
      .filter((currency): currency is string => Boolean(currency))
  );
  const known = items.every((item) => item.known) && currencies.size <= 1;
  const left = known
    ? items.reduce((sum, item) => sum + (item.left ?? 0), 0)
    : undefined;
  const currency = currencies.size === 1 ? [...currencies][0] : undefined;
  return {
    known,
    spent,
    ...(left !== undefined ? { left } : {}),
    ...(currency ? { currency } : {}),
    counted,
    uncounted,
  };
}
