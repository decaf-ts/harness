import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type { TaskPriority, TaskSource, TaskStatus } from "./types";

/**
 * @description Persisted board task.
 * @summary One row in `harness_tasks`. Tasks authored locally and tasks
 * imported by the Jira/GitHub board-source plugins share this table; `source`
 * and `externalId` identify imported rows so intake is idempotent.
 * @class Task
 * @extends Model
 * @category Tasks
 */
@table("harness_tasks")
@model()
export class Task extends Model {
  constructor(data?: ModelArg<Task>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  title!: string;

  @prop()
  description?: string;

  @required()
  @column()
  status!: TaskStatus;

  @required()
  @column()
  priority!: TaskPriority;

  @prop()
  @column()
  projectId?: string;

  /** Workspace the task belongs to, inside its project. */
  @prop()
  @column()
  workspaceId?: string;

  @prop()
  @column()
  parentId?: string;

  @prop()
  @column()
  assignee?: string;

  @prop()
  @column()
  agentProfileId?: string;

  @prop()
  @column()
  workflowId?: string;

  @prop()
  @column()
  sessionId?: string;

  @prop()
  @column()
  runId?: string;

  @required()
  @column()
  source!: TaskSource;

  @prop()
  @column()
  externalId?: string;

  @prop()
  @column()
  externalUrl?: string;

  @prop()
  @column()
  branch?: string;

  @prop()
  @column()
  order!: number;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}

/**
 * @description Directed dependency between two tasks.
 * @summary `taskId` depends on `dependsOnTaskId`; the pair is unique. Edges are
 * validated to stay acyclic when created through the task service.
 * @class TaskDependency
 * @extends Model
 * @category Tasks
 */
@table("harness_task_dependencies")
@model()
export class TaskDependency extends Model {
  constructor(data?: ModelArg<TaskDependency>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  taskId!: string;

  @required()
  @column()
  dependsOnTaskId!: string;

  @prop()
  createdAt!: number;
}

/**
 * @description Stable dependency id for a `(taskId, dependsOnTaskId)` pair.
 * @param {string} taskId - the depending task.
 * @param {string} dependsOnTaskId - the task being depended on.
 * @returns {string} the deterministic primary key.
 * @function dependencyId
 * @memberOf module:harness/core/task
 */
export function dependencyId(
  taskId: string,
  dependsOnTaskId: string
): string {
  return `${taskId}->${dependsOnTaskId}`;
}
