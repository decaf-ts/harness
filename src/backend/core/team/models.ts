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

export function toSnapshot(task: TeamTask): TeamTaskSnapshot {
  const snapshot: TeamTaskSnapshot = {
    id: task.id,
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

export function fromSnapshot(snapshot: TeamTaskSnapshot): TeamTask {
  return new TeamTask(snapshot as ModelArg<TeamTask>);
}

export function snapshotRecord(
  snapshot: TeamTaskSnapshot
): Record<string, any> {
  return { ...snapshot };
}
