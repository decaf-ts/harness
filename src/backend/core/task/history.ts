import type { CostRow } from "../cost/CostRow";
import type { Session } from "../../../shared/session/models";
import type { CostLine } from "../../../shared/tasks/cost";
import { sumCost } from "./cost";
import type { TaskView } from "./types";

/**
 * @description One past orchestration of a workspace, as the page History lists it
 * @summary `state` comes from the last main task of the conversation: `done`
 * when it ended, `waits` when it is `in_review` or `blocked` waiting for the
 * person (`waiting.who` `person`), any other or none `open`. `total` counts the
 * tasks that are not divided and not cancelled; `done` of them are `done`.
 * `teamName` is absent when the team was deleted; `cost` is absent when the
 * orchestration made no call.
 * @interface OrchestrationRow
 * @category Tasks
 */
export interface OrchestrationRow {
  sessionId: string;
  title: string;
  teamName?: string;
  createdAt: number;
  archived: boolean;
  state: "open" | "waits" | "done";
  done: number;
  total: number;
  cost?: CostLine;
}

/**
 * @description The orchestrations of a workspace, the newest first
 * @summary The sessions that carry an `orchestration` of one workspace,
 * archived ones included, ordered by `createdAt` the newest first and then by
 * the session id. The pages of the history are slices of this order.
 * @param {readonly Session[]} sessions - every conversation (`SessionLogService.listSessions`).
 * @param {string} workspaceId - workspace of the page.
 * @return {Session[]} the orchestration conversations of the workspace, the newest first.
 * @function orderedOrchestrations
 * @category Tasks
 */
export function orderedOrchestrations(
  sessions: readonly Session[],
  workspaceId: string
): Session[] {
  return sessions
    .filter(
      (session) =>
        Boolean(session.orchestration) && session.workspaceId === workspaceId
    )
    .map((session, index) => ({
      session,
      index,
      at: new Date(session.createdAt).getTime(),
    }))
    .sort(
      (left, right) =>
        right.at - left.at ||
        (left.session.sessionId < right.session.sessionId
          ? -1
          : left.session.sessionId > right.session.sessionId
            ? 1
            : 0) ||
        left.index - right.index
    )
    .map(({ session }) => session);
}

/**
 * @description The rows of the page History, one for each orchestration given
 * @summary The tasks given are those of the session ids of these
 * orchestrations (`TaskService.list({ sessionIds })`), read once for all, and
 * the calls are every stored call (`CostService.all`). A task belongs to the
 * conversation of its root main task; its subtasks are those below it.
 * @param {object} input - the orchestration conversations of the page, their tasks, the stored calls and the names of the teams.
 * @param {readonly Session[]} input.sessions - the orchestration conversations of the page, the newest first.
 * @param {readonly TaskView[]} input.tasks - the tasks of those conversations.
 * @param {readonly CostRow[]} input.rows - every stored call.
 * @param {ReadonlyMap<string, string>} [input.teamNames] - name of each team by its id; a team that is not there was deleted.
 * @return {OrchestrationRow[]} one row for each conversation given, in the same order.
 * @function orchestrationRows
 * @category Tasks
 */
export function orchestrationRows(input: {
  sessions: readonly Session[];
  tasks: readonly TaskView[];
  rows: readonly CostRow[];
  teamNames?: ReadonlyMap<string, string>;
}): OrchestrationRow[] {
  const { sessions, tasks, rows, teamNames } = input;
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const rootOf = (task: TaskView): TaskView => {
    const seen = new Set<string>();
    let cursor = task;
    while (cursor.parentId && byId.has(cursor.parentId) && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      cursor = byId.get(cursor.parentId) as TaskView;
    }
    return cursor;
  };
  const roots = new Map(
    tasks.map((task) => [task.id, rootOf(task)] as const)
  );
  return sessions.map((session) => {
    const own = tasks.filter(
      (task) => roots.get(task.id)?.sessionId === session.sessionId
    );
    const ownIds = new Set(own.map((task) => task.id));
    const mains = own
      .filter((task) => roots.get(task.id)?.id === task.id)
      .sort(
        (left, right) =>
          left.createdAt - right.createdAt ||
          (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
      );
    const last = mains[mains.length - 1];
    const state: OrchestrationRow["state"] = !last
      ? "open"
      : last.status === "done"
        ? "done"
        : (last.status === "in_review" || last.status === "blocked") &&
            last.waiting?.who === "person"
          ? "waits"
          : "open";
    const parents = new Set(
      own
        .map((task) => task.parentId)
        .filter((id): id is string => Boolean(id))
    );
    const counted = own.filter(
      (task) => !parents.has(task.id) && task.status !== "cancelled"
    );
    const teamId = session.orchestration?.teamId;
    const teamName = teamId ? teamNames?.get(teamId) : undefined;
    const calls = rows.filter(
      (row) =>
        row.sessionId === session.sessionId ||
        (Boolean(row.taskId) && ownIds.has(row.taskId as string))
    );
    const cost = calls.length ? sumCost(calls) : undefined;
    return {
      sessionId: session.sessionId,
      title: session.title,
      ...(teamName ? { teamName } : {}),
      createdAt: new Date(session.createdAt).getTime(),
      archived: session.status === "archived",
      state,
      done: counted.filter((task) => task.status === "done").length,
      total: counted.length,
      ...(cost ? { cost } : {}),
    };
  });
}
