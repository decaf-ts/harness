/**
 * @module harness/core/task/context
 * @description The text a task hands to the agent or workflow that starts it.
 */
import type { TaskView } from "./types";

/** Longest task context handed to a run. */
const MAX_CONTEXT_CHARS = 8_000;

function bound(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}\u2026`;
}

/**
 * @description The task as a short text for the run that starts it
 * @summary Title, id, status, priority and the optional project, parent,
 * assignee and description, cut at 8000 characters.
 * @param {TaskView} task - the task.
 * @returns {string} the task context text.
 * @function taskContext
 * @category Tasks
 */
export function taskContext(task: TaskView): string {
  const lines = [`Task: ${task.title}`];
  lines.push(`Task id: ${task.id}`);
  lines.push(`Status: ${task.status}`);
  lines.push(`Priority: ${task.priority}`);
  if (task.projectId) lines.push(`Project: ${task.projectId}`);
  if (task.parentId) lines.push(`Parent task: ${task.parentId}`);
  if (task.assignee) lines.push(`Assignee: ${task.assignee}`);
  if (task.description) {
    lines.push("", "Description:", task.description);
  }
  return bound(lines.join("\n"), MAX_CONTEXT_CHARS);
}
