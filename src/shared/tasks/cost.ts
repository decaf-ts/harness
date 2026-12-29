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
