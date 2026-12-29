import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  list,
  Model,
  type ModelArg,
  model,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

/**
 * @description One command that proves the work of a task.
 * @summary `minutes` is the time limit of the command; `run` is the shell line.
 * @interface WorkspaceCheck
 * @category Tasks
 */
export interface WorkspaceCheck {
  name: string;
  run: string;
  minutes: number;
}

/**
 * @description The checks of one workspace
 * @summary One row in `harness_workspace_checks`: the setup run before the work
 * and the checks run after it, or the SHA-256 of the `.harness/checks.json` file
 * of the folder that the person approved.
 * @class WorkspaceChecks
 * @extends Model
 * @category Tasks
 */
@table("harness_workspace_checks")
@model()
export class WorkspaceChecks extends Model {
  constructor(data?: ModelArg<WorkspaceChecks>) {
    super(data);
  }

  /** Id of the workspace. */
  @pk()
  id!: string;

  @prop()
  setup?: string;

  @prop()
  setupMinutes?: number;

  @prop()
  @list([Object])
  checks!: WorkspaceCheck[];

  /** SHA-256 of the file of the repository that the person approved. */
  @prop()
  approvedFileHash?: string;

  @prop()
  updatedAt!: number;
}
