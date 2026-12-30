/**
 * @module harness/core/task/agentActivity
 * @description What one agent does now in a workspace, from the tasks of the workspace and its main conversation.
 */
import type { AgentActivity } from "../../../shared/agents/types";
import type { TaskView } from "./types";

/** Order of tasks: the one changed last first. */
function later(left: TaskView, right: TaskView): number {
  return (
    (right.updatedAt ?? 0) - (left.updatedAt ?? 0) ||
    (right.lastActivityAt ?? 0) - (left.lastActivityAt ?? 0) ||
    (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  );
}

/**
 * @description What an agent does now, from its tasks and its main conversation
 * @summary `running`: the main conversation has a turn now. `asked`: it waits for a talk, a question or an approval.
 * `works` when the main conversation runs, a task of it is `in_progress` with activity, or a task of the list is
 * `in_review` waiting on it as the reviewer, with the title of the newest such task as `on`; `waits` when the main
 * conversation is asked, or a task of it is `in_review`, `blocked` or `in_progress` with no activity, with the title
 * of the newest such task as `on`; else `rests`. A holder is no sign of work. Of several tasks in one state, the
 * one changed last.
 * @param {string} agentId - agent profile id.
 * @param {readonly TaskView[]} tasks - tasks of the workspace.
 * @param {{ running: boolean; asked: boolean }} main - whether the main conversation runs a turn or is asked.
 * @return {{ state: AgentActivity; on?: string }} its state and, when a task, the title of the one it is busy with.
 * @function agentActivity
 * @category Tasks
 */
export function agentActivity(
  agentId: string,
  tasks: readonly TaskView[],
  main: { running: boolean; asked: boolean }
): { state: AgentActivity; on?: string } {
  if (main.running) return { state: "works" };
  const own = tasks.filter((task) => task.agentProfileId === agentId);
  const working = [
    ...own.filter(
      (task) =>
        task.status === "in_progress" && task.lastActivityAt !== undefined
    ),
    ...tasks.filter(
      (task) =>
        task.status === "in_review" &&
        task.waiting?.on === "reviewer" &&
        task.waiting?.who === agentId
    ),
  ].sort(later)[0];
  if (working) return { state: "works", on: working.title };
  const waiting = own
    .filter(
      (task) =>
        task.status === "in_review" ||
        task.status === "blocked" ||
        (task.status === "in_progress" && task.lastActivityAt === undefined)
    )
    .sort(later)[0];
  if (waiting) return { state: "waits", on: waiting.title };
  if (main.asked) return { state: "waits" };
  return { state: "rests" };
}
