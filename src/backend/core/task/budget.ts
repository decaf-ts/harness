/**
 * @description The cap that stopped a task or a call
 * @summary `cap` names the scope that reached its limit: the company, the
 * project, the provider, the agent, the run or the task. `name` is the title
 * of the task, the id of the provider, of the project, of the agent or of the
 * run; it is absent for the company. `spent` and `limit` are in the unit
 * `unit`, money in `currency` or tokens. `ask` is true when the layer's
 * `onCap` lets the person go on over the limit until the end of the turn; it
 * is always false for a cap written on the task itself.
 * @interface BudgetStop
 * @category Tasks
 */
export interface BudgetStop {
  cap: "company" | "project" | "provider" | "agent" | "run" | "task";
  /** Title of the task, id of the provider, project, agent or run; absent for the company. */
  name?: string;
  /** What was spent and the limit, in the unit of `unit`. */
  spent: number;
  limit: number;
  unit: "money" | "tokens";
  currency?: string;
  /** Some call of this scope had no known price. */
  priceUnknown: boolean;
  /** Period the cap is of: the present local month or day; absent for a task or run cap. */
  period?: "month" | "day";
  /** True when reaching the cap asks to go on until the end of the turn instead of stopping. */
  ask: boolean;
}

function amount(value: number): string {
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded);
}

/**
 * @description One line naming the cap that was reached and its numbers
 * @summary `task "Login" reached 1.2 of 1 USD`; `company reached 120000 of
 * 100000 tokens`. A cap of the month ends with ` this month` and one of the
 * day with ` today`.
 * @param {BudgetStop} stop - the cap that stopped the work.
 * @return {string} the text naming the cap and what was spent against the limit.
 * @function budgetText
 * @category Tasks
 */
export function budgetText(stop: BudgetStop): string {
  const unit =
    stop.unit === "tokens" ? "tokens" : (stop.currency ?? "USD");
  const head =
    stop.cap === "company"
      ? "company"
      : `${stop.cap} "${stop.name ?? ""}"`;
  const period =
    stop.period === "month"
      ? " this month"
      : stop.period === "day"
        ? " today"
        : "";
  return `${head} reached ${amount(stop.spent)} of ${amount(stop.limit)} ${unit}${period}`;
}

/**
 * @description The message of a refused model call or start at a cap
 * @summary `Budget reached: <budgetText>. Raise it in the settings, or in the
 * card of the task, and send again.`
 * @param {BudgetStop} stop - the cap that stopped the work.
 * @return {string} the full sentence shown to the person or sent to the agent.
 * @function budgetReachedText
 * @category Tasks
 */
export function budgetReachedText(stop: BudgetStop): string {
  return `Budget reached: ${budgetText(stop)}. Raise it in the settings, or in the card of the task, and send again.`;
}
