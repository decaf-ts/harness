import { descendantsOf, findCycle } from "./graph";
import type { TaskGraphEdge, TaskView } from "./types";

/**
 * @description What {@link parentRefusal} reads about a proposed move
 * @summary `under` is the agents under the agent of the new task, taken from
 * the rules of the team; absent when the task has no team.
 * @interface ParentRefusalInput
 * @category Tasks
 */
export interface ParentRefusalInput {
  task: TaskView;
  parent: TaskView | null;
  tasks: readonly TaskView[];
  edges: readonly TaskGraphEdge[];
  under?: readonly string[];
}

/**
 * @description Whether a task began and so cannot change its task above
 * @summary True when the task has a run, a holder, a folder or a workflow
 * with a run, or a status that is neither `backlog`, `todo` nor `blocked`.
 * @param {TaskView} task - the task to judge.
 * @return {boolean} `true` when the task already began.
 * @function taskBegan
 * @category Tasks
 */
export function taskBegan(task: TaskView): boolean {
  if (task.runId || task.holder || task.worktree) return true;
  return (
    task.status !== "backlog" &&
    task.status !== "todo" &&
    task.status !== "blocked"
  );
}

/**
 * @description Whether a node of the graph may be moved under another task
 * @summary The first two rows of the table of {@link parentRefusal}: the task
 * and every task below it did not begin, and the task is not the main task of
 * a conversation. The graph projection fills `movable` with it.
 * @param {TaskView} task - the task to judge.
 * @param {readonly TaskView[]} tasks - every task known.
 * @return {boolean} `true` when the task may be moved.
 * @function taskMovable
 * @category Tasks
 */
export function taskMovable(
  task: TaskView,
  tasks: readonly TaskView[]
): boolean {
  if (!task.parentId && task.sessionId) return false;
  if (taskBegan(task)) return false;
  return !descendantsOf(tasks, task.id).some(taskBegan);
}

/**
 * @description Why a task cannot go under another one, or nothing
 * @summary Pure check, in the order of the refusal table: the task or one
 * below it already began; it is the main task of a conversation; the new task
 * above is the present one; the new task above is the task itself or is below
 * it; the new task above ended or is `in_review` (a main task `in_review` or
 * `blocked` is taken); it is of another project or workspace; for a task of a
 * team the new task above is absent or of another main task, did not begin (no
 * conversation), or the agent of the task is not under the agent of the new
 * task; or the needs and the new place would wait for each other in a circle.
 * @param {ParentRefusalInput} input - the task, the proposed parent, every task, the graph edges and the agents allowed under the parent.
 * @return {string | undefined} the reason of the refusal, or `undefined` when the move is allowed.
 * @function parentRefusal
 * @category Tasks
 */
export function parentRefusal(input: ParentRefusalInput): string | undefined {
  const { task, parent, tasks, edges, under } = input;
  const below = descendantsOf(tasks, task.id);
  if (taskBegan(task) || below.some(taskBegan)) {
    return "It already began: its branch comes from the task above it now";
  }
  if (!task.parentId && task.sessionId) {
    return "This is the main task of a conversation";
  }
  if ((task.parentId ?? null) === (parent?.id ?? null)) {
    return "It is already there";
  }
  if (parent && (parent.id === task.id || below.some((item) => item.id === parent.id))) {
    return "A task cannot be under itself";
  }
  if (
    parent &&
    (parent.status === "done" ||
      parent.status === "cancelled" ||
      (parent.status === "in_review" && Boolean(parent.parentId)))
  ) {
    return `"${parent.title}" does not take more work`;
  }
  if (
    parent &&
    ((task.projectId ?? "") !== (parent.projectId ?? "") ||
      (task.workspaceId ?? "") !== (parent.workspaceId ?? ""))
  ) {
    return `"${parent.title}" is of another project`;
  }
  if (task.teamId) {
    if (!parent) return "It belongs to another request";
    if (mainRootOf(task, tasks) !== mainRootOf(parent, tasks)) {
      return "It belongs to another request";
    }
    if (!parent.sessionId) {
      return `"${parent.title}" did not begin: nobody there can receive the result`;
    }
    const allowed = under ?? [];
    if (!task.agentProfileId || !allowed.includes(task.agentProfileId)) {
      return `${task.agentProfileId ?? "Its agent"} does not work under ${parent.agentProfileId ?? "the agent of the new task"}`;
    }
  }
  if (parent) {
    const proposed = [
      ...edges.map((edge) => ({ from: edge.from, to: edge.to })),
      { from: parent.id, to: task.id },
    ];
    const nodes = tasks.map((item) => item.id);
    const report = findCycle(nodes, proposed);
    if (report.hasCycle) return "They would wait for each other";
  }
  return undefined;
}

function mainRootOf(task: TaskView, tasks: readonly TaskView[]): string {
  const byId = new Map(tasks.map((item) => [item.id, item]));
  const seen = new Set<string>();
  let cursor: TaskView | undefined = task;
  while (cursor?.parentId && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    cursor = byId.get(cursor.parentId) ?? cursor;
    if (cursor.id === task.id) break;
  }
  return cursor?.id ?? task.id;
}
