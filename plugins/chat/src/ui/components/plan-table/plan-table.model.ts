/**
 * @module harness-chat/ui/components/plan-table/plan-table.model
 * @description The steps of a plan, read from a call of the todo tools.
 */

/** State of one step, as the todo tools store it. */
export type ChatPlanStepStatus = 'pending' | 'in_progress' | 'completed';

/** One step of the plan: a todo entry, with nothing the call does not carry. */
export interface ChatPlanStep {
  readonly id: string;
  readonly label: string;
  readonly status: ChatPlanStepStatus;
}

const STATUSES: readonly unknown[] = ['pending', 'in_progress', 'completed'] satisfies ChatPlanStepStatus[];

/** Steps of a `{ todos }` payload, or `null` when any entry is not a complete todo. */
function stepsOf(payload: Record<string, unknown>): ChatPlanStep[] | null {
  const todos = payload['todos'];
  if (!Array.isArray(todos)) return null;
  const steps: ChatPlanStep[] = [];
  for (const [index, todo] of todos.entries()) {
    const { content, status } = (todo ?? {}) as { content?: unknown; status?: unknown };
    if (typeof content !== 'string' || !content.trim() || !STATUSES.includes(status)) return null;
    steps.push({ id: `plan-${index}`, label: content.trim(), status: status as ChatPlanStepStatus });
  }
  return steps;
}

/**
 * @description Read the plan of one finished tool call
 * @summary The result is the stored list, so it wins; the arguments stand for it when `todo_write` has no readable
 * result. A partial or malformed list gives `null` as a whole: a missing state is never guessed.
 * @param {string} name - tool name.
 * @param {Record<string, unknown>} input - parsed arguments.
 * @param {Record<string, unknown>} output - parsed result.
 * @return {ChatPlanStep[] | null} the steps in order, or `null` when the call carries no plan.
 */
export function chatPlanSteps(
  name: string,
  input: Record<string, unknown>,
  output: Record<string, unknown>
): ChatPlanStep[] | null {
  if (name !== 'todo_write' && name !== 'todo_read') return null;
  return stepsOf(output) ?? (name === 'todo_write' ? stepsOf(input) : null);
}
