import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  list,
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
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
