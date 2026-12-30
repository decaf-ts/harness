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

/**
 * @description How one run of a check ended
 * @summary `running` from its start until the command ends; then `pass` for
 * exit code 0, `fail` for another code or a command that could not start,
 * `timeout` when it passed its minutes and `stopped` when the signal stopped it.
 * @typedef {('running'|'pass'|'fail'|'timeout'|'stopped')} CheckRunResult
 * @category Tasks
 */
export type CheckRunResult = "running" | "pass" | "fail" | "timeout" | "stopped";

/**
 * @description One run of one check: kept from its start.
 * @summary One row in `harness_workspace_check_runs`. `place` says who ran it:
 * `workspace` for a person in the folder of the workspace, `task` for the
 * program of a task. `log` keeps the last 65,536 characters of what it printed,
 * without secrets; `cut` says when the log was cut or the command output was.
 * @class WorkspaceCheckRun
 * @extends Model
 * @category Tasks
 */
@table("harness_workspace_check_runs")
@model()
export class WorkspaceCheckRun extends Model {
  constructor(data?: ModelArg<WorkspaceCheckRun>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  workspaceId!: string;

  /** `workspace`: a person ran it in the folder of the workspace; `task`: the program, for a task. */
  @required()
  @column()
  place!: "workspace" | "task";

  @prop()
  @column()
  taskId?: string;

  @required()
  @column()
  name!: string;

  @required()
  @prop()
  command!: string;

  @required()
  @column()
  result!: CheckRunResult;

  @required()
  @column()
  startedAt!: number;

  @prop()
  seconds?: number;

  /** What it printed, at most 65,536 characters, the last ones. */
  @prop()
  log?: string;

  @prop()
  cut?: boolean;
}
