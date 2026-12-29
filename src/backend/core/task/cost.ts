import type { CostRow } from "../cost/CostRow";
import { descendantsOf } from "./graph";
import type { TaskView } from "./types";

/**
 * @description Cost and tokens of a set of calls, added up
 * @summary Tokens, call count and cost; `currency` is the first currency of
 * the rows, and `priceKnown` is `false` when some call had no known price or
 * when two currencies were found.
 * @interface CostLine
 * @category Tasks
 */
export interface CostLine {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  calls: number;
  cost: number;
  currency?: string;
  priceKnown: boolean;
}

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
