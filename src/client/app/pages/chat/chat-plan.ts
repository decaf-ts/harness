import type { HarnessPlanStep, HarnessPlanStepStatus } from "@decaf-ts/for-angular/harness-ui";
import type { HarnessSessionEvent } from "../../services/harness-api.client";

const TODO_TOOLS = new Set(["todo_write", "todo_read"]);

function asRecord(value: unknown): Record<string, any> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : undefined;
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

function normalizeStatus(value: unknown): HarnessPlanStepStatus {
  return value === "in_progress" || value === "completed" ? value : "pending";
}

function todosToSteps(todos: unknown): HarnessPlanStep[] | undefined {
  if (!Array.isArray(todos)) return undefined;
  const steps: HarnessPlanStep[] = [];
  todos.forEach((todo, index) => {
    const record = asRecord(todo);
    const label = typeof record?.["content"] === "string" ? record["content"].trim() : "";
    if (!label) return;
    steps.push({
      id: `plan-${index}`,
      label,
      status: normalizeStatus(record?.["status"]),
    });
  });
  return steps;
}

function todosFromEvent(event: HarnessSessionEvent): HarnessPlanStep[] | undefined {
  const payload = event.payload ?? {};
  const call = asRecord(payload["call"]);
  const result = asRecord(payload["result"]);
  const message = asRecord(payload["message"]);
  const name =
    (typeof call?.["name"] === "string" && call["name"]) ||
    (typeof result?.["name"] === "string" && result["name"]) ||
    (typeof message?.["name"] === "string" && message["name"]) ||
    "";
  if (!TODO_TOOLS.has(name)) return undefined;

  const meta = asRecord(result?.["meta"]);
  const metaSteps = todosToSteps(meta?.["todos"]);
  if (metaSteps) return metaSteps;

  const fromResult = asRecord(parseJson(result?.["content"]));
  const resultSteps = todosToSteps(fromResult?.["todos"]);
  if (resultSteps) return resultSteps;

  const fromMessage = asRecord(parseJson(message?.["content"]));
  const messageSteps = todosToSteps(fromMessage?.["todos"]);
  if (messageSteps) return messageSteps;

  return undefined;
}

/**
 * @description Project the session's durable plan from its event log.
 * @summary Reads the latest `todo_write`/`todo_read` tool result (or call
 * arguments) and maps the stored todo list to prioritized plan steps. Uses the
 * durable result `meta.todos`, then the JSON `content`, then the tool message
 * content so all persisted forms resolve. Returns an empty list when the log
 * carries no plan — never a fabricated one.
 * @param {HarnessSessionEvent[]} events - durable session events.
 * @returns {HarnessPlanStep[]} the projected plan steps.
 * @function planStepsFromEvents
 * @category Client
 */
export function planStepsFromEvents(
  events: readonly HarnessSessionEvent[],
): HarnessPlanStep[] {
  let steps: HarnessPlanStep[] | undefined;
  for (const event of events) {
    if (event.type !== "tool/result" && event.type !== "tool/call") continue;
    const found = todosFromEvent(event);
    if (found) steps = found;
  }
  return steps ?? [];
}
