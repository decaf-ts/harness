import "reflect-metadata";
import { createHash } from "node:crypto";
import { column, pk, table } from "@decaf-ts/core";
import {
  list,
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { Task } from "../task/models";
import type { TaskStatus } from "../task/types";
import type { TeamTaskSnapshot, TeamTaskStatus } from "./types";

export const TEAM_TASK_CREATED_EVENT = "team/task/created";
export const TEAM_TASK_UPDATED_EVENT = "team/task/updated";

@table("harness_team_tasks")
@model()
export class TeamTask extends Model {
  constructor(data?: ModelArg<TeamTask>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  teamId!: string;

  @required()
  @column()
  revision!: number;

  @required()
  @column()
  subject!: string;

  @required()
  @column()
  description!: string;

  @required()
  @column()
  status!: TeamTaskStatus;

  @prop()
  ownerId?: string;

  @prop()
  ownerName?: string;

  @prop()
  @list(() => String)
  blockedBy!: string[];

  @prop()
  @list(() => String)
  writeScopes!: string[];

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}

@table("harness_team_task_events")
@model()
export class TeamTaskEvent extends Model {
  constructor(data?: ModelArg<TeamTaskEvent>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  teamId!: string;

  @required()
  @column()
  taskId!: string;

  @required()
  @column()
  revision!: number;

  @required()
  @column()
  type!: string;

  @prop()
  task!: Record<string, any>;

  @prop()
  ts!: number;
}

/**
 * @description Builds the storage key of one team task
 * @summary Task ids are team-local in the team view, so the persisted row
 * key carries the team id. The separator is outside the id pattern of
 * `validation.ts`, so the key is unambiguous.
 * @param {string} teamId - team identity.
 * @param {string} taskId - team-local task id.
 * @return {string} the unique storage key.
 * @function taskStorageKey
 */
export function taskStorageKey(teamId: string, taskId: string): string {
  return `${teamId}+${taskId}`;
}

export function toSnapshot(task: TeamTask): TeamTaskSnapshot {
  const prefix = `${task.teamId}+`;
  const id = task.id.startsWith(prefix)
    ? task.id.slice(prefix.length)
    : task.id;
  const snapshot: TeamTaskSnapshot = {
    id,
    teamId: task.teamId,
    revision: task.revision,
    subject: task.subject,
    description: task.description,
    status: task.status,
    blockedBy: [...(task.blockedBy ?? [])],
    writeScopes: [...(task.writeScopes ?? [])],
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
  if (task.ownerId !== undefined) snapshot.ownerId = task.ownerId;
  if (task.ownerName !== undefined) snapshot.ownerName = task.ownerName;
  return snapshot;
}

export function fromSnapshot(
  snapshot: TeamTaskSnapshot,
  storageKey: string = taskStorageKey(snapshot.teamId, snapshot.id)
): TeamTask {
  return new TeamTask({
    ...snapshot,
    id: storageKey,
  } as ModelArg<TeamTask>);
}

export function snapshotRecord(
  snapshot: TeamTaskSnapshot
): Record<string, any> {
  return { ...snapshot };
}

const TEAM_STATUS_OF_TASK: Record<TaskStatus, TeamTaskStatus> = {
  backlog: "pending",
  todo: "pending",
  in_progress: "in_progress",
  in_review: "in_progress",
  blocked: "pending",
  done: "completed",
  cancelled: "deleted",
};

const TASK_STATUS_OF_TEAM: Record<TeamTaskStatus, TaskStatus> = {
  pending: "todo",
  in_progress: "in_progress",
  completed: "done",
  deleted: "cancelled",
};

/**
 * @description Storage key of one row in the task table
 * @summary `<teamId>+<id>` hashed with SHA-1, so one row of a list always
 * gets the same task id and stays apart from the ids of cards.
 * @param {string} teamId - team the list belongs to.
 * @param {string} id - id of the row in the list.
 * @return {string} the task id.
 * @function listTaskId
 */
export function listTaskId(teamId: string, id: string): string {
  return `list-${createHash("sha1")
    .update(taskStorageKey(teamId, id))
    .digest("hex")}`;
}

const LIST_TEAM_PREFIX = "list:";

/**
 * @description Builds the task row that keeps one row of a list
 * @summary Only this function and {@link snapshotOf} know the table between
 * a team task and a task of the kind `list`.
 * @param {TeamTaskSnapshot} snapshot - the row of the list.
 * @return {Task} the task row to write.
 * @function taskOf
 */
export function taskOf(snapshot: TeamTaskSnapshot): Task {
  return new Task({
    id: listTaskId(snapshot.teamId, snapshot.id),
    title: snapshot.subject,
    description: snapshot.description,
    status: TASK_STATUS_OF_TEAM[snapshot.status],
    priority: "medium",
    source: "local",
    order: 0,
    kind: "list",
    teamId: `${LIST_TEAM_PREFIX}${snapshot.teamId}`,
    list: { id: snapshot.id, needs: [...snapshot.blockedBy] },
    writeScopes: [...snapshot.writeScopes],
    revision: snapshot.revision,
    createdAt: snapshot.createdAt,
    updatedAt: snapshot.updatedAt,
    holder: snapshot.ownerId ?? (null as unknown as string),
    assignee: snapshot.ownerName ?? (null as unknown as string),
  } as ModelArg<Task>);
}

/**
 * @description Reads the row of a list kept in a task row
 * @param {Task} task - a row of the kind `list`.
 * @return {TeamTaskSnapshot} the row of the list.
 * @function snapshotOf
 */
export function snapshotOf(task: Task): TeamTaskSnapshot {
  const teamId = task.teamId ?? "";
  const list = task.list ?? { id: task.id, needs: [] };
  const snapshot: TeamTaskSnapshot = {
    id: list.id,
    teamId: teamId.startsWith(LIST_TEAM_PREFIX)
      ? teamId.slice(LIST_TEAM_PREFIX.length)
      : teamId,
    revision: task.revision ?? 0,
    subject: task.title,
    description: task.description ?? "",
    status: TEAM_STATUS_OF_TASK[task.status],
    blockedBy: [...(list.needs ?? [])],
    writeScopes: [...(task.writeScopes ?? [])],
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
  if (task.holder !== undefined && task.holder !== null) {
    snapshot.ownerId = task.holder;
  }
  if (task.assignee !== undefined && task.assignee !== null) {
    snapshot.ownerName = task.assignee;
  }
  return snapshot;
}
