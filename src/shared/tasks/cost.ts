/**
 * @module shared/tasks/cost
 * @description Cost and token totals of a set of calls, shared by the task runtime and its screens.
 */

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
 * @description About what a branch, or the whole graph, costs in the end
 * @summary `spent` is what was already spent; `left` is the mean of the
 * finished tasks of the same agents less what each open task already spent.
 * `known` is false when no open task has an agent with a finished one to
 * compare with, or when two currencies are involved; a branch with no open
 * task is known and spends nothing more.
 * @interface CostProjection
 * @category Tasks
 */
export interface CostProjection {
  /** False when no open task has an agent with a finished one to compare with, or with two currencies. */
  known: boolean;
  /** What the branch spent, `sumCost` of `rowsOfTree`. */
  spent: number;
  /** About what the open tasks still spend. */
  left?: number;
  currency?: string;
  /** Open tasks with a mean to compare with, and without one. */
  counted: number;
  uncounted: number;
}
