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
import type { TaskPullRequest } from "./delivery";
import type {
  TaskFinished,
  TaskKind,
  TaskMessageFacts,
  TaskMessageKind,
  TaskPriority,
  TaskQuestion,
  TaskSource,
  TaskStanding,
  TaskStatus,
  TaskWaiting,
  TaskWorktree,
} from "./types";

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

  /** Workflow, run and block that made the card, when a workflow did; absent otherwise. */
  @prop()
  madeBy?: { workflowId: string; runId: string; blockId: string };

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

  /** What the task asks for. Absent on an older row reads `work`. */
  @prop()
  @column()
  kind?: TaskKind;

  /** Revision of the row; absent on an older row reads 0. */
  @prop()
  revision?: number;

  /** Criteria the task is done by. */
  @prop()
  @list(() => String)
  acceptance?: string[];

  /** Paths the task may write, when narrowed. */
  @prop()
  @list(() => String)
  writeScopes?: string[];

  /** For whom, or for what, the task waits. */
  @prop()
  waiting?: TaskWaiting;

  /** Column of the board the card is drawn in; absent is chosen by the board. */
  @prop()
  @column()
  columnId?: string;

  /** Labels of the card, trimmed and each once. */
  @prop()
  @list(() => String)
  labels?: string[];

  /** Name of the status of the ticket in its source, as last read. */
  @prop()
  @column()
  externalStatus?: string;

  /** When the card entered `in_progress`; cleared when it leaves. */
  @prop()
  startedAt?: number;

  /** Time the work of the card took while it ran, in milliseconds. */
  @prop()
  workedMs?: number;

  /** How the checks and reviews of the card stand; cleared at a new start. */
  @prop()
  standing?: TaskStanding;

  /** Number of comments its ticket has, as last read from its source. */
  @prop()
  comments?: number;

  /** When the card was put away from the board; absent while on the board. */
  @prop()
  archivedAt?: number;

  /** Who holds the task for a run. */
  @prop()
  @column()
  holder?: string;

  /** Conversation that asked for the task. */
  @prop()
  @column()
  requesterSessionId?: string;

  /** Team that owns the task. */
  @prop()
  @column()
  teamId?: string;

  /** Id and needs of the row in the private list of a conversation; only on a row of the kind `list`. */
  @prop()
  list?: { id: string; needs: string[] };

  /** State of the wake notice of the task. */
  @prop()
  notice?: "due" | "sent";

  /** Time of the newest note already told to the lead, on the main task. */
  @prop()
  notesToldAt?: number;

  /** Who stopped the agent last, while nothing started it again. */
  @prop()
  stoppedBy?: "person" | "agent";

  /** The asked agent only answers: it changes nothing and asks nobody. */
  @prop()
  answerOnly?: boolean;

  /** How a talk ended without an answer. */
  @prop()
  endedBy?: "failed" | "stopped";

  /** The person stopped who asked: the end of the card wakes nobody. */
  @prop()
  quiet?: boolean;

  /** Request of the person this row comes from. */
  @prop()
  @column()
  chain?: string;

  /** How many agents were asked, one by the other, up to this one. */
  @prop()
  chainDepth?: number;

  /** When it became done. */
  @prop()
  doneAt?: number;

  /** Whether the talk comes from a message of a limited device. */
  @prop()
  fromDevice?: boolean;

  /** Whether worktrees are asked for the task. */
  @prop()
  worktrees?: boolean;

  /** What happens to its folder and branch after the merge; absent reads the main task or the setting. */
  @prop()
  afterMerge?: "remove" | "keep-branch" | "keep";

  /** What was kept of its folder and branch after the merge. */
  @prop()
  folderKept?: "folder" | "branch";

  /** Folder and branch of the task. */
  @prop()
  worktree?: TaskWorktree;

  /** Pull request that delivers the task, kept after it opens. */
  @prop()
  pullRequest?: TaskPullRequest;

  /** What a finished task changed, stored before its merge or deliver. */
  @prop()
  finished?: TaskFinished;

  /** Attempts spent on the task. */
  @prop()
  attempts?: number;

  /** Review rounds spent on the task. */
  @prop()
  rounds?: number;

  /** Dollar cap of the task. */
  @prop()
  budgetUsd?: number;

  /** Token cap of the task. */
  @prop()
  budgetTokens?: number;

  /** Estimate of the agent, in minutes, as it gave it. */
  @prop()
  estimateMinutes?: number;

  @prop()
  createdAt!: number;

  @prop()
  @column()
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
 * @description One row of the thread of a task.
 * @summary Kept in `harness_task_messages`, one row for each report, question,
 * answer, verdict, check, merge and message said about a task. An id is never
 * stored twice.
 * @class TaskMessage
 * @extends Model
 * @category Tasks
 */
@table("harness_task_messages")
@model()
export class TaskMessage extends Model {
  constructor(data?: ModelArg<TaskMessage>) {
    super(data);
  }

  @pk() id!: string;

  @required() @column() taskId!: string;

  @required() @column() kind!: TaskMessageKind;

  @required() @prop() author!: string;

  @prop() text!: string;

  @prop() question?: TaskQuestion;

  @prop() facts?: TaskMessageFacts;

  @required() @prop() createdAt!: number;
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
