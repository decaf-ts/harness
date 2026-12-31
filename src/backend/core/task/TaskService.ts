import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  Condition,
  ModelService,
  OrderDirection,
  PagingError,
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../shared/errors";
import { withHarnessContext } from "../context";
import {
  TaskCycleError,
  TaskError,
  TaskNotFoundError,
  TaskRouteReferenceError,
  TaskTransitionError,
} from "./errors";
import { AdapterBoundModelService } from "../persistence/AdapterBoundModelService";
import type { ProjectService } from "../project/ProjectService";
import type { AgentProfileService } from "../studio/AgentProfileService";
import { criticalPath, descendantsOf, findCycle, topologicalOrder } from "./graph";
import { diffPlan, type PlanTask } from "./replan";
import { dependencyId, Task, TaskDependency, TaskMessage } from "./models";
import type { TaskPullRequest } from "./delivery";
import type {
  CreateTaskRequest,
  CycleReport,
  DecomposeRequest,
  SetTaskRouteRequest,
  TaskEdgeKind,
  TaskFinished,
  TaskGraphEdge,
  TaskGraphView,
  TaskKind,
  TaskMessageKind,
  TaskMessageView,
  TaskPriority,
  TaskStanding,
  TaskStatus,
  TaskView,
  TaskWaiting,
  TaskWorktree,
  UpdateTaskRequest,
} from "./types";
import {
  ACTIVE_TASK_STATUSES,
  OFF_BOARD_KINDS,
  TASK_KINDS,
  TASK_MESSAGE_KINDS,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "./types";

const DEFAULT_PRIORITY: TaskPriority = "medium";
/** Limit of any row of the thread except a report. */
const MAX_MESSAGE_CHARS = 20_000;
/** Limit of a report row; a longer report is cut in the middle. */
const MAX_REPORT_CHARS = 200_000;

function cutReport(value: string, max: number): string {
  if (value.length <= max) return value;
  let marker = "";
  let keep = max;
  for (let round = 0; round < 3; round += 1) {
    const omitted = value.length - keep;
    marker = `\n\n[... ${omitted} characters left out ...]\n\n`;
    keep = Math.max(0, max - marker.length);
  }
  const room = Math.max(0, max - marker.length);
  const head = Math.ceil(room / 2);
  const tail = room - head;
  return `${value.slice(0, head)}${marker}${tail > 0 ? value.slice(value.length - tail) : ""}`;
}
const DEFAULT_WAITING: TaskWaiting = {
  on: "person",
  who: "person",
  why: "Moved by a person",
};

const ALLOWED_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  backlog: ["todo", "cancelled"],
  todo: ["in_progress", "blocked", "cancelled"],
  in_progress: ["in_review", "blocked", "todo", "cancelled"],
  in_review: ["done", "in_progress", "blocked", "cancelled"],
  blocked: ["todo", "in_progress", "cancelled"],
  done: [],
  cancelled: [],
};

const PROGRAM_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  backlog: [...ALLOWED_TRANSITIONS.backlog, "in_progress"],
  todo: [...ALLOWED_TRANSITIONS.todo],
  in_progress: [...ALLOWED_TRANSITIONS.in_progress, "done"],
  in_review: [...ALLOWED_TRANSITIONS.in_review, "todo"],
  blocked: [...ALLOWED_TRANSITIONS.blocked],
  done: [],
  cancelled: [],
};

const TERMINAL: ReadonlySet<TaskStatus> = new Set(["done", "cancelled"]);

/**
 * @description One stored change of a task announced to the listeners of
 * {@link TaskService.onTask}.
 * @summary `created` comes from a new row; `moved` when the status or the
 * chosen column differs from before; `changed` for any other write. `from`
 * carries the status, the chosen column and who the card waited for before the
 * write.
 * @interface TaskEvent
 * @category Tasks
 */
export interface TaskEvent {
  type: "created" | "moved" | "changed";
  task: TaskView;
  from?: {
    status: TaskStatus;
    columnId?: string;
    waitingWho?: string;
  };
}

/**
 * @description Fields the program owns when it settles a task.
 * @summary `null` clears a field; `undefined` leaves it unchanged.
 * `expectedRevision` and `expectedHolder` refuse the write when the stored
 * task differs.
 * @interface TaskSettlePatch
 */
export interface TaskSettlePatch {
  status?: TaskStatus;
  waiting?: TaskWaiting | null;
  holder?: string | null;
  runId?: string | null;
  sessionId?: string | null;
  agentProfileId?: string | null;
  workflowId?: string | null;
  requesterSessionId?: string | null;
  teamId?: string | null;
  notice?: "due" | "sent" | null;
  /** Time of the newest note told to the lead; `null` clears it. */
  notesToldAt?: number | null;
  /** Who stopped the agent last; `null` clears it once it starts again. */
  stoppedBy?: "person" | "agent" | null;
  /** How a talk ended without an answer; `null` clears it. */
  endedBy?: "failed" | "stopped" | null;
  /** The person stopped who asked: its end wakes nobody; `null` clears it. */
  quiet?: boolean | null;
  worktrees?: boolean | null;
  /** After-merge choice of the task; `null` clears it. */
  afterMerge?: "remove" | "keep-branch" | "keep" | null;
  /** What was kept after the merge; `null` clears it. */
  folderKept?: "folder" | "branch" | null;
  worktree?: TaskWorktree | null;
  /** Pull request that delivers the task; `null` clears it. */
  pullRequest?: TaskPullRequest | null;
  /** What a finished task changed; `null` clears it. */
  finished?: TaskFinished | null;
  branch?: string | null;
  attempts?: number | null;
  rounds?: number | null;
  kind?: TaskKind | null;
  expectedRevision?: number;
  expectedHolder?: string | null;
}

/**
 * @description Request of {@link TaskService.createTalk}
 * @summary A request of one agent to another: a row of kind `talk`, priority
 * `medium`, status `todo`, with the workspace and project of the caller and
 * the task above it when there is one.
 * @interface TaskTalkInput
 * @category Tasks
 */
export interface TaskTalkInput {
  title: string;
  /** The text of the request: 1 to 20,000 characters. */
  description: string;
  agentProfileId: string;
  requesterSessionId: string;
  /** The asked agent only answers. */
  answerOnly?: boolean;
  workspaceId?: string;
  projectId?: string;
  teamId?: string;
  parentId?: string;
  /** Request of the person this row comes from. */
  chain?: string;
  /** How many agents were asked, one by the other, up to this one. */
  chainDepth?: number;
  /** Whether the talk comes from a message of a limited device. */
  fromDevice?: boolean;
}

/**
 * @description Request of {@link TaskService.createCode}
 * @summary A change of code an agent asks for: a card of kind `code`, priority
 * `medium`, status `todo`, with its requester, the card above it when it has
 * one, its team and whether worktrees are asked for.
 * @interface TaskCodeInput
 * @category Tasks
 */
export interface TaskCodeInput {
  /** 1 to 200 characters. */
  title: string;
  /** 1 to 20,000 characters. */
  description: string;
  /** Up to 20, each 1 to 500 characters. */
  acceptance?: string[];
  agentProfileId: string;
  requesterSessionId: string;
  workspaceId?: string;
  projectId?: string;
  parentId?: string;
  teamId?: string;
  worktrees?: boolean;
  /** Request of the person this row comes from. */
  chain?: string;
  /** How many agents were asked, one by the other, up to this one. */
  chainDepth?: number;
}

/**
 * @description Main task requested by a plan of a lead
 * @summary Created when the lead has no open main task; its kind is `code` when
 * any subtask of the plan is `code`.
 * @interface TaskPlanMainInput
 * @category Tasks
 */
export interface TaskPlanMainInput {
  title: string;
  description?: string;
  acceptance?: string[];
  kind?: TaskKind;
}

/**
 * @description One subtask requested by a plan
 * @summary `needs` names keys of the same plan or ids of sibling tasks. `writes`
 * becomes the `writeScopes` of the task.
 * @interface TaskPlanItemInput
 * @category Tasks
 */
export interface TaskPlanItemInput {
  key: string;
  /** Id of the task, when the caller fixes it; an existing id is answered as it is. */
  id?: string;
  title: string;
  description?: string;
  /** Agent the card is given to; absent leaves it unassigned. */
  agentProfileId?: string;
  kind?: TaskKind;
  acceptance?: string[];
  needs?: string[];
  writeScopes?: string[];
  priority?: TaskPriority;
  /** Status the task starts in; absent is `todo`. */
  status?: TaskStatus;
  /** Workflow, run and block that made the card, when a workflow did. */
  madeBy?: { workflowId: string; runId: string; blockId: string };
  estimateMinutes?: number;
  /** Request of the person this row comes from. */
  chain?: string;
  /** How many agents were asked, one by the other, up to this one. */
  chainDepth?: number;
}

/**
 * @description Who owns a plan and the team it belongs to
 * @interface TaskPlanOwner
 * @category Tasks
 */
export interface TaskPlanOwner {
  requesterSessionId?: string;
  teamId?: string;
  worktrees?: boolean;
  workspaceId?: string;
  /** Project the tasks belong to when they have no parent. */
  projectId?: string;
  /** Lead agent of the main task created by the plan. */
  leadAgentId?: string;
}

/**
 * @description Request to store a plan of tasks in one change
 * @interface TaskPlanInput
 * @category Tasks
 */
export interface TaskPlanInput {
  /** Main task to create when the lead has no open one. */
  main?: TaskPlanMainInput;
  /** Task the subtasks go under, when it already exists. */
  parentId?: string;
  items: TaskPlanItemInput[];
  owner: TaskPlanOwner;
}

/**
 * @description Stored result of a plan, one task for each item of the request
 * @interface TaskPlanResult
 * @category Tasks
 */
export interface TaskPlanResult {
  /** Main task of the lead, or the task the subtasks went under. */
  mainId: string;
  /** Tasks in the order of the request items. */
  tasks: TaskView[];
}

/**
 * @description Stored result of a plan applied again
 * @interface TaskReplanResult
 * @category Tasks
 */
export interface TaskReplanResult {
  /** Task the subtasks go under. */
  taskId: string;
  /** How many subtasks this call added. */
  added: number;
  /** The direct subtasks after the change, without the cancelled ones. */
  tasks: TaskView[];
}

/**
 * @description What a change of the task above a task carries
 * @summary `revision` must be the present revision of the task or the change
 * is refused with `409`; `requesterSessionId` becomes the requester of the
 * task (`null` clears it, absent leaves it).
 * @interface SetParentOptions
 * @category Tasks
 */
export interface SetParentOptions {
  revision: number;
  requesterSessionId?: string | null;
}

/**
 * @description What the refusal check of a parent change reads
 * @summary Every task and the graph edges, read inside the queue of the store
 * after the caller asked; the task and its proposed parent are their views.
 * @interface SetParentContext
 * @category Tasks
 */
export interface SetParentContext {
  task: TaskView;
  parent: TaskView | null;
  tasks: TaskView[];
  edges: TaskGraphEdge[];
}

/**
 * @description Reason a task cannot go under the proposed parent, or nothing
 * @typedef {(context: SetParentContext) => string | undefined | Promise<string | undefined>} SetParentCheck
 * @category Tasks
 */
export type SetParentCheck = (
  context: SetParentContext
) => string | undefined | Promise<string | undefined>;

function madeByValue(
  value: unknown,
  field: string
): { workflowId: string; runId: string; blockId: string } | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new TaskError(`${field} must be an object`);
  }
  const raw = value as Record<string, unknown>;
  return {
    workflowId: text(raw.workflowId, `${field}.workflowId`, 120),
    runId: text(raw.runId, `${field}.runId`, 200),
    blockId: text(raw.blockId, `${field}.blockId`, 200),
  };
}

function nullableRoute(
  value: unknown,
  field: string,
  max: number
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") {
    throw new TaskError(`${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return null;
  if (trimmed.length > max) {
    throw new TaskError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || !value.trim().length) {
    throw new TaskError(`${field} must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw new TaskError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function optionalText(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new TaskError(`${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw new TaskError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function status(value: unknown, fallback?: TaskStatus): TaskStatus {
  if (value === undefined && fallback) return fallback;
  if (typeof value !== "string" || !TASK_STATUSES.includes(value as TaskStatus)) {
    throw new TaskError(
      `status must be one of ${TASK_STATUSES.join(", ")}; received "${String(
        value
      )}"`
    );
  }
  return value as TaskStatus;
}

function priority(value: unknown): TaskPriority {
  if (value === undefined) return DEFAULT_PRIORITY;
  if (
    typeof value !== "string" ||
    !TASK_PRIORITIES.includes(value as TaskPriority)
  ) {
    throw new TaskError(
      `priority must be one of ${TASK_PRIORITIES.join(", ")}; received "${String(
        value
      )}"`
    );
  }
  return value as TaskPriority;
}

function kindValue(value: unknown, fallback: TaskKind = "work"): TaskKind {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "string" || !TASK_KINDS.includes(value as TaskKind)) {
    throw new TaskError(
      `kind must be one of ${TASK_KINDS.join(", ")}; received "${String(value)}"`
    );
  }
  if (value === "list") {
    throw new TaskError("A task of the kind list can only be written by its list");
  }
  return value as TaskKind;
}

function messageKind(value: unknown): TaskMessageKind {
  if (
    typeof value !== "string" ||
    !TASK_MESSAGE_KINDS.includes(value as TaskMessageKind)
  ) {
    throw new TaskError(
      `kind must be one of ${TASK_MESSAGE_KINDS.join(", ")}; received "${String(
        value
      )}"`
    );
  }
  return value as TaskMessageKind;
}

function stringList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new TaskError(`${field} must be a list of strings`);
  }
  return [...(value as string[])];
}

/** Most labels a card may carry. */
const MAX_LABELS = 20;
/** Most characters one label may have. */
const MAX_LABEL_CHARS = 60;

function labelsValue(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new TaskError("labels must be a list of strings");
  }
  if (value.length > MAX_LABELS) {
    throw new TaskError(`labels must be at most ${MAX_LABELS} items`);
  }
  const trimmed = (value as string[]).map((item) => {
    const label = item.trim();
    if (!label.length || label.length > MAX_LABEL_CHARS) {
      throw new TaskError(
        `each label must be 1 to ${MAX_LABEL_CHARS} characters`
      );
    }
    return label;
  });
  return [...new Set(trimmed)];
}

function budgetUsd(value: unknown): number | undefined {
  if (value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new TaskError("budgetUsd must be a non-negative number");
  }
  return value;
}

function budgetTokens(value: unknown): number | undefined {
  if (value === null) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new TaskError("budgetTokens must be a non-negative integer");
  }
  return value;
}

function afterMergeValue(
  value: unknown
): "remove" | "keep-branch" | "keep" | undefined {
  if (value === null) return undefined;
  if (value !== "remove" && value !== "keep-branch" && value !== "keep") {
    throw new TaskError("afterMerge must be one of remove, keep-branch, keep");
  }
  return value;
}

function pullRequestValue(value: unknown): TaskPullRequest | undefined {
  if (value === null) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TaskError("pullRequest must be an object");
  }
  const raw = value as Record<string, unknown>;
  const host = typeof raw.host === "string" ? raw.host.trim() : "";
  const repository =
    typeof raw.repository === "string" ? raw.repository.trim() : "";
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  const number = raw.number;
  if (!host || !repository || !url) {
    throw new TaskError("pullRequest needs host, repository and url");
  }
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1) {
    throw new TaskError("pullRequest number must be a positive whole number");
  }
  return { host, repository, number, url };
}

function folderKeptValue(value: unknown): "folder" | "branch" | undefined {
  if (value === null) return undefined;
  if (value !== "folder" && value !== "branch") {
    throw new TaskError("folderKept must be one of folder, branch");
  }
  return value;
}

function noticeValue(value: unknown): "due" | "sent" {
  if (value !== "due" && value !== "sent") {
    throw new TaskError('notice must be one of due, sent');
  }
  return value;
}

function stoppedByValue(value: unknown): "person" | "agent" {
  if (value !== "person" && value !== "agent") {
    throw new TaskError("stoppedBy must be one of person, agent");
  }
  return value;
}

function endedByValue(value: unknown): "failed" | "stopped" {
  if (value !== "failed" && value !== "stopped") {
    throw new TaskError("endedBy must be one of failed, stopped");
  }
  return value;
}

function countValue(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new TaskError(`${field} must be a non-negative integer`);
  }
  return value;
}

/** Estimate of a task, in minutes: a whole number from 1 to 10,080, or nothing. */
function estimateValue(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 10_080
  ) {
    throw new TaskError(`${field} must be a whole number from 1 to 10080`);
  }
  return value;
}

function clearedValue<T>(
  previous: T | undefined,
  next: T | undefined
): T | undefined {
  return next === undefined && previous !== undefined
    ? (null as unknown as T)
    : next;
}

/**
 * @description Column to store after a status change.
 * @summary The same status keeps the chosen column; another status forgets it.
 * @param {Task} current - the stored row.
 * @param {TaskStatus} next - the status being stored.
 * @returns {string | undefined} the column to store, or `null` to clear it.
 */
function keptColumn(
  current: Task,
  next: TaskStatus
): string | undefined {
  if (current.status === next) return current.columnId;
  return clearedValue<string>(current.columnId, undefined);
}

/**
 * @description Board task engine.
 * @summary Owns the persisted `harness_tasks`/`harness_task_dependencies`
 * rows and the task lifecycle gate `create -> decompose -> run (in_progress)
 * -> review (in_review) -> done`. Decomposition links children by `parentId`
 * (the `decomposes` graph edge) and the `done` transition is refused while any
 * child is still open. Dependencies are validated to stay acyclic before they
 * are persisted.
 * @class TaskService
 * @extends Service
 * @category Tasks
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const tasks = Service.get<TaskService>("harness-tasks");
 * const task = await tasks.create({ title: "Wire the board" });
 * await tasks.transition(task.id, "in_progress");
 * ```
 */
@service("harness-tasks")
export class TaskService extends Service {
  private taskRepo?: ModelService<Task>;
  private dependencyRepo?: ModelService<TaskDependency>;
  private messageRepo?: ModelService<TaskMessage>;
  private queue: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<() => void>();
  private readonly taskListeners = new Set<(event: TaskEvent) => void>();
  private eventBuffer: TaskEvent[] = [];
  /** Last creation time given to a message, so rows of one thread keep their order. */
  private readonly lastMessageAt = new Map<string, number>();

  constructor() {
    super();
  }

  /**
   * @description The same service over the adapter with this alias
   * @summary A list of a conversation uses the one of the session log.
   * @param {string} alias - adapter alias the three stores are bound to.
   * @returns {TaskService} a task service bound to that adapter alias.
   */
  static over(alias: string): TaskService {
    const Original =
      (TaskService as unknown as { __original?: typeof TaskService })
        .__original ?? TaskService;
    const instance = new Original();
    instance.taskRepo = new AdapterBoundModelService(
      Task,
      Repository.forModel<Task, Repo<Task>>(Task, alias)
    );
    instance.dependencyRepo = new AdapterBoundModelService(
      TaskDependency,
      Repository.forModel<TaskDependency, Repo<TaskDependency>>(
        TaskDependency,
        alias
      )
    );
    instance.messageRepo = new AdapterBoundModelService(
      TaskMessage,
      Repository.forModel<TaskMessage, Repo<TaskMessage>>(TaskMessage, alias)
    );
    return instance;
  }

  /**
   * @description Every row of the kind `list`, ended ones included
   * @param {string} [teamId] - restrict to the list of one team.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<Task[]>} the stored rows of the list.
   */
  async listRows(
    teamId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Task[]> {
    const scope = teamId === undefined ? undefined : `list:${teamId}`;
    const rows = (await this.tasks().select().execute(...args)) as Task[];
    return rows.filter(
      (row) =>
        row.kind === "list" &&
        (scope === undefined || row.teamId === scope)
    );
  }

  /**
   * @description Creates or replaces one row of the kind `list`, whole and as given
   * @param {Task} row - the row to store; its kind must be `list`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<Task>} the stored row.
   * @throws {TaskError} (400) when the row is not of the kind `list`.
   */
  async putListRow(
    row: Task,
    ...args: MaybeContextualArg<any>
  ): Promise<Task> {
    if (!row || row.kind !== "list") {
      throw new TaskError("Only a row of the kind list can be written here");
    }
    return this.enqueue(async () => {
      let exists = true;
      try {
        await this.tasks().read(row.id, ...args);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
        exists = false;
      }
      if (exists) return this.write(row, ...args);
      const created = await this.tasks().create(row, ...args);
      this.recordTaskEvent({ type: "created", task: this.view(created) });
      this.notify();
      return created;
    });
  }

  /**
   * @description Listen to every successful write of a task or of a dependency.
   * @param {function(): void} listener - called after each successful create, update, route, transition and dependency write.
   * @returns {function(): void} stops listening.
   */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // A listener that throws never breaks the write.
      }
    }
  }

  /**
   * @description Listen to every stored change of a task
   * @summary One event for each stored write, announced after the write left
   * the queue, in the order of the writes: `created` for a new row, `moved`
   * when the status or the chosen column differs from before, `changed`
   * otherwise. Both `moved` and `changed` carry `from` with the status, the
   * column and who the card waited for before the write. A listener that throws
   * is logged and breaks nothing.
   * @param {function(TaskEvent): void} listener - called after each stored change.
   * @returns {function(): void} stops listening.
   */
  onTask(listener: (event: TaskEvent) => void): () => void {
    this.taskListeners.add(listener);
    return () => {
      this.taskListeners.delete(listener);
    };
  }

  private recordTaskEvent(event: TaskEvent): void {
    this.eventBuffer.push(event);
  }

  private emitTaskEvents(events: readonly TaskEvent[]): void {
    for (const event of events) {
      for (const listener of [...this.taskListeners]) {
        try {
          listener(event);
        } catch (error: unknown) {
          const { log } = this.logCtx(withHarnessContext([]), this.emitTaskEvents);
          log.error("A task listener failed", error);
        }
      }
    }
  }

  /**
   * @description Tell the listeners of `onChange` that the view changed, writing nothing.
   * @summary Used when only memory changed (a note, the activity of a run, the
   * model in use) and the page must read the board again.
   * @returns {void}
   */
  announce(): void {
    this.notify();
  }

  /**
   * @description Tell the listeners of `onChange` that a task changed without writing it
   * @summary Runs only `notify()`; used when a reading of the site changed what a card
   * shows and the page must read the board again.
   * @param {string} taskId - the task that changed.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {void}
   * @category Tasks
   */
  touch(taskId: string, ...args: MaybeContextualArg<any>): void {
    void taskId;
    void args;
    this.notify();
  }

  private tasks(): ModelService<Task> {
    if (!this.taskRepo) {
      this.taskRepo = ModelService.forModel<Task, ModelService<Task>>(Task);
    }
    return this.taskRepo;
  }

  private dependencies(): ModelService<TaskDependency> {
    if (!this.dependencyRepo) {
      this.dependencyRepo = ModelService.forModel<
        TaskDependency,
        ModelService<TaskDependency>
      >(TaskDependency);
    }
    return this.dependencyRepo;
  }

  private messages(): ModelService<TaskMessage> {
    if (!this.messageRepo) {
      this.messageRepo = ModelService.forModel<
        TaskMessage,
        ModelService<TaskMessage>
      >(TaskMessage);
    }
    return this.messageRepo;
  }

  /**
   * @description Runs one change of the store at a time.
   * @param {function(): Promise<T>} run - the change to run.
   * @returns {Promise<T>} the result of the change.
   * @private
   */
  private enqueue<T>(run: () => Promise<T>): Promise<T> {
    const previous = this.queue;
    const wrapped = async (): Promise<T> => {
      const mark = this.eventBuffer.length;
      let value: T;
      try {
        value = await run();
      } catch (error: unknown) {
        this.eventBuffer.splice(mark);
        throw error;
      }
      const events = this.eventBuffer.splice(mark);
      this.emitTaskEvents(events);
      return value;
    };
    const result = previous.then(wrapped, wrapped);
    this.queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  private fromOf(previous: Task): NonNullable<TaskEvent["from"]> {
    return {
      status: previous.status,
      ...(previous.columnId !== undefined && previous.columnId !== null
        ? { columnId: previous.columnId }
        : {}),
      ...(previous.waiting?.who !== undefined
        ? { waitingWho: previous.waiting.who }
        : {}),
    };
  }

  private recordWrite(previous: Task, next: Task): void {
    const moved =
      previous.status !== next.status ||
      (previous.columnId ?? undefined) !== (next.columnId ?? undefined);
    this.recordTaskEvent({
      type: moved ? "moved" : "changed",
      task: this.view(next),
      from: this.fromOf(previous),
    });
  }

  /**
   * @description Write the task and tell the listeners once.
   * @param {Task} next - the task row to store.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<Task>} the stored row.
   * @private
   */
  private async write(
    next: Task,
    ...args: MaybeContextualArg<any>
  ): Promise<Task> {
    const previous = await this.row(next.id, ...args);
    const updated = await this.tasks().update(next, ...args);
    this.recordWrite(previous, updated);
    this.notify();
    return updated;
  }

  private nextRevision(current: Task): number {
    return (current.revision ?? 0) + 1;
  }

  private assertRevision(
    id: string,
    current: Task,
    expectedRevision: number | undefined
  ): void {
    if (expectedRevision === undefined) return;
    const present = current.revision ?? 0;
    if (expectedRevision !== present) {
      throw new TaskTransitionError(
        `Task "${id}" changed: revision ${expectedRevision} is now ${present}`
      );
    }
  }

  private async assertProjectWorkspace(
    projectId: string | undefined,
    workspaceId: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!workspaceId || !projectId) return;
    const projects = Service.get<ProjectService>("harness-projects");
    try {
      const project = await projects.get(projectId, ...args);
      if (
        project.workspaceIds?.length &&
        !projects.holds(project, workspaceId)
      ) {
        throw new TaskRouteReferenceError(
          "The workspace belongs to another project"
        );
      }
    } catch (error: unknown) {
      if (!(error instanceof HarnessError && error.code === 404)) {
        throw error;
      }
      // An unknown project leaves the project id the caller gave.
    }
  }

  private async assertAgentProfile(
    agentProfileId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await Service.get<AgentProfileService>(
        "harness-agent-profiles"
      ).getStored(agentProfileId, ...args);
    } catch (error: unknown) {
      if (error instanceof HarnessError && error.code === 404) {
        throw new TaskRouteReferenceError(
          `Agent profile "${agentProfileId}" was not found`
        );
      }
      throw error;
    }
  }

  private messageView(row: TaskMessage): TaskMessageView {
    return {
      id: row.id,
      taskId: row.taskId,
      kind: row.kind,
      author: row.author,
      text: row.text ?? "",
      ...(row.question ? { question: row.question } : {}),
      ...(row.facts ? { facts: row.facts } : {}),
      createdAt: row.createdAt,
    };
  }

  /**
   * @description List tasks, optionally filtered.
   * @param {object} [filter] - optional filter.
   * @param {TaskStatus} [filter.status] - restrict to one status.
   * @param {string} [filter.projectId] - restrict to one project.
   * @param {string} [filter.workspaceId] - restrict to one workspace.
   * @param {string} [filter.parentId] - restrict to one parent task.
   * @param {string} [filter.source] - restrict to one task source.
   * @param {readonly TaskKind[]} [filter.kinds] - restrict to these task kinds; absent leaves out the kinds of {@link OFF_BOARD_KINDS}.
   * @param {string} [filter.chain] - restrict to the tasks of one chain of requests.
   * @param {string} [filter.sessionId] - restrict to the main tasks of one conversation and all tasks below them.
   * @param {readonly string[]} [filter.sessionIds] - restrict to the main tasks of these conversations and all tasks below them, in place of one id.
   * @param {string} [filter.requesterSessionId] - restrict to the tasks one conversation asked for; read by the query.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView[]>} matching tasks ordered by board order.
   */
  async list(
    filter: {
      status?: TaskStatus;
      projectId?: string;
      workspaceId?: string;
      parentId?: string;
      source?: string;
      kinds?: readonly TaskKind[];
      chain?: string;
      sessionId?: string;
      sessionIds?: readonly string[];
      requesterSessionId?: string;
    } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    const requester = filter.requesterSessionId;
    const rows = (requester
      ? await this.tasks()
          .select()
          .where(Condition.attr<Task>("requesterSessionId").eq(requester))
          .execute(...args)
      : await this.tasks().select().execute(...args)) as Task[];
    const dependencies = (rows.length
      ? requester
        ? await this.dependencies()
            .select()
            .where(
              Condition.attr<TaskDependency>("taskId").in(
                rows.map((row) => row.id)
              )
            )
            .execute(...args)
        : await this.dependencies().select().execute(...args)
      : []) as TaskDependency[];
    const statusById = new Map(rows.map((row) => [row.id, row.status]));
    const subtasks = new Map<string, { done: number; total: number }>();
    for (const row of rows) {
      if (!row.parentId) continue;
      const kind = row.kind ?? "work";
      if (OFF_BOARD_KINDS.includes(kind)) continue;
      const entry = subtasks.get(row.parentId) ?? { done: 0, total: 0 };
      entry.total += 1;
      if (row.status === "done") entry.done += 1;
      subtasks.set(row.parentId, entry);
    }
    const openNeeds = new Map<string, number>();
    for (const dependency of dependencies) {
      const target = statusById.get(dependency.dependsOnTaskId);
      if (target === undefined || target === "done") continue;
      openNeeds.set(
        dependency.taskId,
        (openNeeds.get(dependency.taskId) ?? 0) + 1
      );
    }
    let scoped: Set<string> | null = null;
    const sessionIds = [
      ...(filter.sessionId ? [filter.sessionId] : []),
      ...(filter.sessionIds ?? []),
    ];
    if (sessionIds.length) {
      const wanted = new Set(sessionIds);
      scoped = new Set(
        rows
          .filter(
            (row) =>
              !row.parentId &&
              row.sessionId !== undefined &&
              wanted.has(row.sessionId)
          )
          .map((row) => row.id)
      );
      let grew = true;
      while (grew) {
        grew = false;
        for (const row of rows) {
          if (!scoped.has(row.id) && row.parentId && scoped.has(row.parentId)) {
            scoped.add(row.id);
            grew = true;
          }
        }
      }
    }
    return rows
      .filter((row) => {
        if (filter.status && row.status !== filter.status) return false;
        if (filter.projectId && row.projectId !== filter.projectId) return false;
        if (filter.workspaceId && row.workspaceId !== filter.workspaceId)
          return false;
        if (filter.parentId && row.parentId !== filter.parentId) return false;
        if (filter.source && row.source !== filter.source) return false;
        if (filter.chain && row.chain !== filter.chain) return false;
        const kind = row.kind ?? "work";
        if (filter.kinds) {
          if (!filter.kinds.includes(kind)) return false;
        } else if (OFF_BOARD_KINDS.includes(kind)) {
          return false;
        }
        if (scoped && !scoped.has(row.id)) return false;
        return true;
      })
      .sort((left, right) => {
        if (left.order !== right.order) return left.order - right.order;
        return left.createdAt - right.createdAt;
      })
      .map((row) =>
        this.view(row, openNeeds.get(row.id) ?? 0, {
          finished: false,
          ...(subtasks.has(row.id) ? { subtasks: subtasks.get(row.id) } : {}),
        })
      );
  }

  /**
   * @description Read the open main task of one conversation
   * @summary Queries the rows of the conversation by its `sessionId`; the open main task is the
   * work, code or talk row without a parent that did not end. No other task is read.
   * @param {string} sessionId - the conversation id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView | undefined>} the open main task, or undefined when the conversation has none open.
   * @category Tasks
   */
  async mainTaskOf(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView | undefined> {
    const id = optionalText(sessionId, "sessionId", 120);
    if (!id) return undefined;
    const rows = (await this.tasks()
      .select()
      .where(Condition.attr<Task>("sessionId").eq(id))
      .execute(...args)) as Task[];
    const main = rows.find((row) => {
      if (row.parentId) return false;
      if (row.status === "done" || row.status === "cancelled") return false;
      const kind = row.kind ?? "work";
      return kind === "work" || kind === "code" || kind === "talk";
    });
    return main ? this.view(main, undefined, { finished: false }) : undefined;
  }

  /**
   * @description Read the dependencies of some tasks by their task ids
   * @summary Queries only the dependency rows whose `taskId` is one of the given ids; no task row is read.
   * @param {readonly string[]} taskIds - the task ids whose dependencies are read.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskDependency[]>} the dependency rows of those tasks.
   * @category Tasks
   */
  async dependenciesOfIds(
    taskIds: readonly string[],
    ...args: MaybeContextualArg<any>
  ): Promise<TaskDependency[]> {
    const ids = [
      ...new Set(
        taskIds.filter((id) => typeof id === "string" && id.length > 0)
      ),
    ];
    if (!ids.length) return [];
    return (await this.dependencies()
      .select()
      .where(Condition.attr<TaskDependency>("taskId").in(ids))
      .execute(...args)) as TaskDependency[];
  }

  /**
   * @description Read one page of tasks of the given statuses, the last changed first
   * @summary Ordered by `updatedAt` descending, then `id` ascending, so a page
   * never repeats or skips a task; the rows of the kinds of {@link OFF_BOARD_KINDS} are left out.
   * A page after the last one has no rows and the same total.
   * @param {{ statuses: readonly TaskStatus[]; projectId?: string }} filter - statuses to include and optional project.
   * @param {number} page - page number from 1.
   * @param {number} limit - rows per page from 1 to 100.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ rows: TaskView[]; total: number }>} this page's tasks and how many match the filter.
   */
  async page(
    filter: { statuses: readonly TaskStatus[]; projectId?: string },
    page: number,
    limit: number,
    ...args: MaybeContextualArg<any>
  ): Promise<{ rows: TaskView[]; total: number }> {
    const { log, ctxArgs } = await this.logCtx(args, "page", true);
    const statuses = Condition.attr<Task>("status").in([
      ...(filter?.statuses ?? []),
    ]);
    const where = filter?.projectId
      ? statuses.and(Condition.attr<Task>("projectId").eq(filter.projectId))
      : statuses;
    const repository = this.tasks().repo.override({
      forcePrepareSimpleQueries: false,
      forcePrepareComplexQueries: false,
    });
    const pager = await repository
      .select()
      .where(
        OFF_BOARD_KINDS.reduce(
          (condition, kind) =>
            condition.and(Condition.attr<Task>("kind").dif(kind)),
          where
        )
      )
      .orderBy("updatedAt", OrderDirection.DSC)
      .thenBy("id", OrderDirection.ASC)
      .paginate(limit, ...ctxArgs);
    let rows: Task[] = [];
    try {
      rows = (await pager.page(page, ...ctxArgs)) as Task[];
    } catch (error: unknown) {
      if (!(error instanceof PagingError)) throw error;
    }
    log.debug(`Read ${rows.length} of ${pager.count} task(s)`);
    return { rows: rows.map((row) => this.view(row)), total: pager.count ?? 0 };
  }

  /**
   * @description List the cards one block of a workflow run made
   * @summary Reads the store for cards whose `madeBy` names the run and block.
   * @param {string} runId - workflow run id.
   * @param {string} blockId - block id of the run.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView[]>} matching cards ordered by `order`, then creation.
   * @category Tasks
   */
  async cardsMadeBy(
    runId: string,
    blockId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    const rows = (await this.tasks().select().execute(...args)) as Task[];
    return rows
      .filter(
        (row) =>
          row.madeBy?.runId === runId && row.madeBy?.blockId === blockId
      )
      .sort(
        (left, right) =>
          left.order - right.order ||
          left.createdAt - right.createdAt ||
          (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
      )
      .map((row) => this.view(row));
  }

  /**
   * @description Read one task.
   * @param {string} id - task id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the task.
   * @throws {TaskNotFoundError} when the id is unknown.
   */
  async get(id: string, ...args: MaybeContextualArg<any>): Promise<TaskView> {
    return this.view(await this.row(id, ...args));
  }

  /**
   * @description Create a task.
   * @param {CreateTaskRequest} request - task fields.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the created task.
   */
  async create(
    request: CreateTaskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.enqueue(() => this.createRow(request, ...args));
  }

  private async createRow(
    request: CreateTaskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    if (!request || typeof request !== "object") {
      throw new TaskError("A task create request is required");
    }
    if (request.parentId) await this.row(request.parentId, ...args);
    const workspaceId = optionalText(request.workspaceId, "workspaceId", 120);
    let projectId = optionalText(request.projectId, "projectId", 120);
    if (workspaceId) {
      const projects = Service.get<ProjectService>("harness-projects");
      if (!projectId) {
        projectId = await projects.projectOf({ workspaceId }, ...args);
      } else {
        await this.assertProjectWorkspace(projectId, workspaceId, ...args);
      }
    }
    const agentProfileId = optionalText(
      request.agentProfileId,
      "agentProfileId",
      120
    );
    if (agentProfileId) await this.assertAgentProfile(agentProfileId, ...args);
    const acceptance =
      request.acceptance === undefined
        ? []
        : stringList(request.acceptance, "acceptance");
    const writeScopes =
      request.writeScopes === undefined
        ? undefined
        : stringList(request.writeScopes, "writeScopes");
    const labels =
      request.labels === undefined ? undefined : labelsValue(request.labels);
    const usd =
      request.budgetUsd === undefined
        ? undefined
        : budgetUsd(request.budgetUsd);
    const tokens =
      request.budgetTokens === undefined
        ? undefined
        : budgetTokens(request.budgetTokens);
    const statusValue = status(request.status, "todo");
    const customId = optionalText(request.id, "id", 120);
    const columnId = optionalText(request.columnId, "columnId", 120);
    const externalStatus = optionalText(
      request.externalStatus,
      "externalStatus",
      240
    );
    const comments =
      request.comments === undefined
        ? undefined
        : countValue(request.comments, "comments");
    const existing = (await this.tasks()
      .select()
      .execute(...args)) as Task[];
    const now = Date.now();
    const order = existing.filter(
      (row) =>
        row.projectId === projectId &&
        row.source === (request.source ?? "local")
    ).length;
    const row = new Task({
      id: customId ?? randomUUID(),
      title: text(request.title, "title", 240),
      description: optionalText(request.description, "description", 20000),
      status: statusValue,
      priority: priority(request.priority),
      projectId,
      workspaceId,
      parentId: optionalText(request.parentId, "parentId", 120),
      assignee: optionalText(request.assignee, "assignee", 120),
      agentProfileId,
      source: request.source ?? "local",
      externalId: optionalText(request.externalId, "externalId", 240),
      externalStatus,
      ...(comments !== undefined ? { comments } : {}),
      externalUrl: optionalText(request.externalUrl, "externalUrl", 2000),
      branch: optionalText(request.branch, "branch", 240),
      ...(columnId !== undefined ? { columnId } : {}),
      order,
      kind: kindValue(request.kind),
      revision: 0,
      acceptance,
      writeScopes,
      labels,
      startedAt: statusValue === "in_progress" ? now : undefined,
      waiting: statusValue === "blocked" ? { ...DEFAULT_WAITING } : undefined,
      budgetUsd: usd,
      budgetTokens: tokens,
      createdAt: now,
      updatedAt: now,
    });
    const created = await this.tasks().create(row, ...args);
    this.recordTaskEvent({ type: "created", task: this.view(created) });
    this.notify();
    return this.view(created);
  }

  /**
   * @description Store a question to an agent as a task of kind `consult`
   * @summary One write inside the store queue: the task is already
   * `in_progress`, held by the child conversation, and never appears on the
   * board. A description over the limit of `create` is cut.
   * @param {{ title: string; description?: string; agentProfileId?: string; requesterSessionId: string; sessionId: string; holder: string; workspaceId?: string; projectId?: string }} request - the consult and its conversations.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the stored consult.
   */
  async consult(
    request: {
      title: string;
      description?: string;
      agentProfileId?: string;
      requesterSessionId: string;
      sessionId: string;
      holder: string;
      workspaceId?: string;
      projectId?: string;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.enqueue(() => this.consultRow(request, ...args));
  }

  private async consultRow(
    request: {
      title: string;
      description?: string;
      agentProfileId?: string;
      requesterSessionId: string;
      sessionId: string;
      holder: string;
      workspaceId?: string;
      projectId?: string;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    if (!request || typeof request !== "object") {
      throw new TaskError("A consult request is required");
    }
    const workspaceId = optionalText(
      request.workspaceId,
      "workspaceId",
      120
    );
    let projectId = optionalText(request.projectId, "projectId", 120);
    if (workspaceId) {
      const projects = Service.get<ProjectService>("harness-projects");
      if (!projectId) {
        projectId = await projects.projectOf({ workspaceId }, ...args);
      } else {
        await this.assertProjectWorkspace(projectId, workspaceId, ...args);
      }
    }
    const agentProfileId = optionalText(
      request.agentProfileId,
      "agentProfileId",
      120
    );
    if (agentProfileId) await this.assertAgentProfile(agentProfileId, ...args);
    const description =
      request.description === undefined || request.description === null
        ? undefined
        : optionalText(
            String(request.description).slice(0, MAX_MESSAGE_CHARS),
            "description",
            MAX_MESSAGE_CHARS
          );
    const existing = (await this.tasks()
      .select()
      .execute(...args)) as Task[];
    const now = Date.now();
    const row = new Task({
      id: randomUUID(),
      title: text(request.title, "title", 240),
      description,
      status: "in_progress",
      priority: priority(undefined),
      projectId,
      workspaceId,
      agentProfileId,
      source: "local",
      order: existing.filter(
        (entry) => entry.projectId === projectId && entry.source === "local"
      ).length,
      kind: "consult",
      revision: 0,
      acceptance: [],
      holder: text(request.holder, "holder", 120),
      requesterSessionId: text(
        request.requesterSessionId,
        "requesterSessionId",
        120
      ),
      sessionId: text(request.sessionId, "sessionId", 120),
      createdAt: now,
      updatedAt: now,
    });
    const created = await this.tasks().create(row, ...args);
    this.recordTaskEvent({ type: "created", task: this.view(created) });
    this.notify();
    return this.view(created);
  }

  /**
   * @description Store a request of one agent to another as a task of kind `talk`
   * @summary One write inside the store queue: the row starts `todo` with priority
   * `medium`, never appears on the board, and keeps the answer mode, the
   * conversation that asked, the workspace and project of the caller and the
   * task above it when there is one.
   * @param {TaskTalkInput} input - the request, its agent and caller.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the stored talk.
   * @throws {TaskError} (400) when the request is malformed.
   * @category Tasks
   */
  async createTalk(
    input: TaskTalkInput,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.enqueue(() => this.createTalkRow(input, ...args));
  }

  private async createTalkRow(
    input: TaskTalkInput,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    if (!input || typeof input !== "object") {
      throw new TaskError("A talk request is required");
    }
    if (input.answerOnly !== undefined && typeof input.answerOnly !== "boolean") {
      throw new TaskError("answerOnly must be a boolean");
    }
    const parentId = optionalText(input.parentId, "parentId", 120);
    if (parentId) await this.row(parentId, ...args);
    const workspaceId = optionalText(input.workspaceId, "workspaceId", 120);
    let projectId = optionalText(input.projectId, "projectId", 120);
    if (workspaceId) {
      const projects = Service.get<ProjectService>("harness-projects");
      if (!projectId) {
        projectId = await projects.projectOf({ workspaceId }, ...args);
      } else {
        await this.assertProjectWorkspace(projectId, workspaceId, ...args);
      }
    }
    const agentProfileId = text(input.agentProfileId, "agentProfileId", 120);
    await this.assertAgentProfile(agentProfileId, ...args);
    const chain = optionalText(input.chain, "chain", 500);
    const chainDepth =
      input.chainDepth === undefined
        ? undefined
        : countValue(input.chainDepth, "chainDepth");
    const existing = (await this.tasks()
      .select()
      .execute(...args)) as Task[];
    const now = Date.now();
    const row = new Task({
      id: randomUUID(),
      title: text(input.title, "title", 240),
      description: text(input.description, "description", MAX_MESSAGE_CHARS),
      status: "todo",
      priority: DEFAULT_PRIORITY,
      projectId,
      workspaceId,
      parentId,
      agentProfileId,
      teamId: optionalText(input.teamId, "teamId", 120),
      source: "local",
      order: existing.filter(
        (entry) => entry.projectId === projectId && entry.source === "local"
      ).length,
      kind: "talk",
      answerOnly: input.answerOnly === true ? true : undefined,
      ...(input.fromDevice ? { fromDevice: true } : {}),
      ...(chain ? { chain } : {}),
      ...(chainDepth !== undefined ? { chainDepth } : {}),
      revision: 0,
      acceptance: [],
      requesterSessionId: text(
        input.requesterSessionId,
        "requesterSessionId",
        120
      ),
      createdAt: now,
      updatedAt: now,
    });
    const created = await this.tasks().create(row, ...args);
    this.recordTaskEvent({ type: "created", task: this.view(created) });
    this.notify();
    return this.view(created);
  }

  /**
   * @description Store a change of code an agent asked for as a card of kind `code`
   * @summary One write inside the store queue: a card that starts `todo` with
   * priority `medium`, the requester, the folder flag, the team and the card
   * above it when it has one. A parent of kind `work` becomes `code`, and the
   * same rule climbs to its own parents, as a plan with a code subtask does.
   * @param {TaskCodeInput} input - the card, who asked and who does it.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the stored card.
   * @throws {TaskError} (400) when the request is malformed.
   * @category Tasks
   */
  async createCode(
    input: TaskCodeInput,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.enqueue(() => this.createCodeRow(input, ...args));
  }

  private async createCodeRow(
    input: TaskCodeInput,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    if (!input || typeof input !== "object") {
      throw new TaskError("A code request is required");
    }
    const title = text(input.title, "title", 200);
    const description = text(input.description, "description", MAX_MESSAGE_CHARS);
    const acceptance =
      input.acceptance === undefined
        ? []
        : stringList(input.acceptance, "acceptance");
    if (acceptance.length > 20) {
      throw new TaskError("acceptance must have at most 20 items");
    }
    for (const item of acceptance) {
      const trimmed = item.trim();
      if (!trimmed.length || trimmed.length > 500) {
        throw new TaskError("acceptance must be 1 to 500 characters");
      }
    }
    if (input.worktrees !== undefined && typeof input.worktrees !== "boolean") {
      throw new TaskError("worktrees must be a boolean");
    }
    const parentId = optionalText(input.parentId, "parentId", 120);
    if (parentId) await this.row(parentId, ...args);
    const workspaceId = optionalText(input.workspaceId, "workspaceId", 120);
    let projectId = optionalText(input.projectId, "projectId", 120);
    if (workspaceId) {
      const projects = Service.get<ProjectService>("harness-projects");
      if (!projectId) {
        projectId = await projects.projectOf({ workspaceId }, ...args);
      } else {
        await this.assertProjectWorkspace(projectId, workspaceId, ...args);
      }
    }
    const agentProfileId = text(input.agentProfileId, "agentProfileId", 120);
    await this.assertAgentProfile(agentProfileId, ...args);
    const chain = optionalText(input.chain, "chain", 500);
    const chainDepth =
      input.chainDepth === undefined
        ? undefined
        : countValue(input.chainDepth, "chainDepth");
    const existing = (await this.tasks()
      .select()
      .execute(...args)) as Task[];
    const now = Date.now();
    const upgraded: Array<{ row: Task; previous: TaskKind | undefined }> = [];
    const written: string[] = [];
    try {
      if (parentId) {
        const seen = new Set<string>();
        let cursor = existing.find((entry) => entry.id === parentId);
        while (
          cursor &&
          !seen.has(cursor.id) &&
          (cursor.kind ?? "work") === "work"
        ) {
          seen.add(cursor.id);
          upgraded.push({ row: cursor, previous: cursor.kind });
          const upgradedRow = new Task({
            ...cursor,
            kind: "code",
            revision: this.nextRevision(cursor),
            updatedAt: now,
          });
          await this.tasks().update(upgradedRow, ...args);
          this.recordWrite(cursor, upgradedRow);
          const parentIdOfCursor: string | undefined = cursor.parentId;
          cursor = parentIdOfCursor
            ? existing.find((entry) => entry.id === parentIdOfCursor)
            : undefined;
        }
      }
      const row = new Task({
        id: randomUUID(),
        title,
        description,
        status: "todo",
        priority: DEFAULT_PRIORITY,
        projectId,
        workspaceId,
        parentId,
        agentProfileId,
        teamId: optionalText(input.teamId, "teamId", 120),
        source: "local",
        order: existing.filter(
          (entry) => entry.projectId === projectId && entry.source === "local"
        ).length,
        kind: "code",
        acceptance,
        ...(chain ? { chain } : {}),
        ...(chainDepth !== undefined ? { chainDepth } : {}),
        requesterSessionId: text(
          input.requesterSessionId,
          "requesterSessionId",
          120
        ),
        ...(input.worktrees !== undefined ? { worktrees: input.worktrees } : {}),
        revision: 0,
        createdAt: now,
        updatedAt: now,
      });
      const created = await this.tasks().create(row, ...args);
      this.recordTaskEvent({ type: "created", task: this.view(created) });
      written.push(created.id);
      this.notify();
      return this.view(created);
    } catch (error: unknown) {
      for (const id of written.reverse()) {
        try {
          await this.tasks().delete(id, ...args);
        } catch {
          // One failed delete never hides the first failure.
        }
      }
      for (const entry of [...upgraded].reverse()) {
        try {
          await this.tasks().update(
            new Task({
              ...entry.row,
              kind: entry.previous,
            }),
            ...args
          );
        } catch {
          // A failed restore never hides the first failure.
        }
      }
      throw error;
    }
  }

  /**
   * @description Store a plan of subtasks, and its main task when it has none
   * @summary One change inside the store queue: it looks again for the open main
   * task and for open tasks with an equal title under the same parent, so two
   * calls at once make one. A task whose title is still open is answered as it is
   * and nothing is created for it. An item with its own `id` that already exists
   * is answered as it is. With no requester, parent or main task the plan is
   * standalone: it looks for no main task and no equal title, and stores items
   * directly under the owner's project and workspace; each item may carry its
   * `status` and `madeBy`. Every dependency row is written before any subtask
   * row appears, so nothing can start one before its needs are known. If a
   * write fails, it deletes in inverse order what this call wrote and throws.
   * @param {TaskPlanInput} input - main task, parent, items and owner (owner fields are optional; projectId names the project when there is no parent).
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskPlanResult>} the main task id and the stored tasks.
   * @throws {TaskError} (400) when the request is malformed.
   * @throws {TaskCycleError} (422) when the needs form a circle.
   * @category Tasks
   */
  async plan(
    input: TaskPlanInput,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskPlanResult> {
    return this.enqueue(() => this.planNow(input, ...args));
  }

  private async planNow(
    input: TaskPlanInput,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskPlanResult> {
    if (!input || typeof input !== "object") {
      throw new TaskError("A task plan is required");
    }
    const rawItems = Array.isArray(input.items) ? input.items : [];
    if (!rawItems.length) {
      throw new TaskError("A plan takes at least one task");
    }
    const owner = input.owner;
    if (!owner || typeof owner !== "object") {
      throw new TaskError("A plan needs its owner");
    }
    const requesterSessionId = optionalText(
      owner.requesterSessionId,
      "requesterSessionId",
      120
    );
    const teamId = optionalText(owner.teamId, "teamId", 120);
    const workspaceId = optionalText(owner.workspaceId, "workspaceId", 120);
    if (owner.worktrees !== undefined && typeof owner.worktrees !== "boolean") {
      throw new TaskError("worktrees must be a boolean");
    }
    const worktrees = owner.worktrees === true;
    let resolvedProjectId = optionalText(owner.projectId, "projectId", 120);
    if (workspaceId && !resolvedProjectId) {
      const projects = Service.get<ProjectService>("harness-projects");
      resolvedProjectId = await projects.projectOf({ workspaceId }, ...args);
    }
    const parsed = rawItems.map((raw, index) => {
      if (!raw || typeof raw !== "object") {
        throw new TaskError(`items[${index}] must be an object`);
      }
      return {
        key: text(raw.key, `items[${index}].key`, 120),
        id: optionalText(raw.id, `items[${index}].id`, 120),
        title: text(raw.title, `items[${index}].title`, 240),
        description: optionalText(
          raw.description,
          `items[${index}].description`,
          20000
        ),
        agentProfileId:
          raw.agentProfileId === undefined
            ? undefined
            : text(
                raw.agentProfileId,
                `items[${index}].agentProfileId`,
                120
              ),
        kind: kindValue(raw.kind, "work"),
        acceptance:
          raw.acceptance === undefined
            ? []
            : stringList(raw.acceptance, `items[${index}].acceptance`),
        writeScopes:
          raw.writeScopes === undefined
            ? undefined
            : stringList(raw.writeScopes, `items[${index}].writeScopes`),
        priority: priority(raw.priority),
        status: status(raw.status, "todo"),
        madeBy: madeByValue(raw.madeBy, `items[${index}].madeBy`),
        needs:
          raw.needs === undefined
            ? []
            : stringList(raw.needs, `items[${index}].needs`),
        estimateMinutes: estimateValue(
          raw.estimateMinutes,
          `items[${index}].estimateMinutes`
        ),
        chain: optionalText(raw.chain, `items[${index}].chain`, 500),
        chainDepth:
          raw.chainDepth === undefined
            ? undefined
            : countValue(raw.chainDepth, `items[${index}].chainDepth`),
      };
    });
    const keys = new Set<string>();
    const titles = new Set<string>();
    for (const item of parsed) {
      if (keys.has(item.key)) {
        throw new TaskError(`duplicate task key "${item.key}"`);
      }
      keys.add(item.key);
      const title = item.title.toLowerCase();
      if (titles.has(title)) {
        throw new TaskError(`duplicate task title "${item.title}"`);
      }
      titles.add(title);
    }
    const rows = (await this.tasks().select().execute(...args)) as Task[];
    const isOpen = (row: Task): boolean =>
      row.status !== "done" && row.status !== "cancelled";
    const standalone = !requesterSessionId && !input.parentId && !input.main;
    const now = Date.now();
    let parent: Task | undefined;
    let mainDraft: Task | undefined;
    if (input.parentId) {
      const parentId = optionalText(input.parentId, "parentId", 120);
      parent = parentId ? rows.find((row) => row.id === parentId) : undefined;
      if (!parent) {
        throw new TaskNotFoundError(
          `Task "${String(input.parentId)}" was not found`
        );
      }
    } else if (input.main) {
      const existingMain = requesterSessionId
        ? [...rows]
            .filter(
              (row) =>
                !row.parentId &&
                row.sessionId === requesterSessionId &&
                isOpen(row)
            )
            .sort(
              (left, right) =>
                left.createdAt - right.createdAt ||
                (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
            )[0]
        : undefined;
      if (existingMain) {
        parent = existingMain;
      } else {
        const main = input.main;
        if (typeof main !== "object") {
          throw new TaskError("A main task is required");
        }
        const leadAgentId = optionalText(owner.leadAgentId, "leadAgentId", 120);
        if (!leadAgentId) {
          throw new TaskError("The main task needs the lead agent");
        }
        await this.assertAgentProfile(leadAgentId, ...args);
        mainDraft = new Task({
          id: randomUUID(),
          title: text(main.title, "main.title", 240),
          description: optionalText(main.description, "main.description", 20000),
          status: "in_progress",
          priority: DEFAULT_PRIORITY,
          projectId: resolvedProjectId,
          workspaceId,
          sessionId: requesterSessionId,
          agentProfileId: leadAgentId,
          source: "local",
          order: 0,
          kind:
            main.kind !== undefined
              ? kindValue(main.kind, "work")
              : parsed.some((item) => item.kind === "code")
                ? "code"
                : "work",
          revision: 0,
          acceptance:
            main.acceptance === undefined
              ? []
              : stringList(main.acceptance, "main.acceptance"),
          teamId,
          worktrees,
          createdAt: now,
          updatedAt: now,
        });
      }
    } else if (!standalone) {
      throw new TaskError("A plan needs the task it goes under");
    }
    const parentIdForChildren = parent?.id ?? mainDraft?.id;
    if (!parentIdForChildren && !standalone) {
      throw new TaskError("A plan needs the task it goes under");
    }
    const siblings = parentIdForChildren
      ? rows.filter((row) => row.parentId === parentIdForChildren)
      : [];
    const reused = new Map<string, Task>();
    for (const item of parsed) {
      if (item.id) {
        const byId = rows.find((row) => row.id === item.id);
        if (byId) {
          reused.set(item.key, byId);
          continue;
        }
      }
      if (standalone) continue;
      const title = item.title.toLowerCase();
      const match = siblings.find(
        (row) => isOpen(row) && row.title.toLowerCase() === title
      );
      if (match) reused.set(item.key, match);
    }
    const newItems = parsed.filter((item) => !reused.has(item.key));
    for (const item of newItems) {
      if (item.agentProfileId) {
        await this.assertAgentProfile(item.agentProfileId, ...args);
      }
    }
    const idByKey = new Map<string, string>();
    for (const item of parsed) {
      const existing = reused.get(item.key);
      idByKey.set(item.key, existing ? existing.id : item.id ?? randomUUID());
    }
    const siblingIds = new Set(siblings.map((row) => row.id));
    const newIds = new Set(
      newItems.map((item) => idByKey.get(item.key) as string)
    );
    const dependencies: Array<{
      taskId: string;
      dependsOnTaskId: string;
    }> = [];
    const edges: Array<{ from: string; to: string }> = [];
    let existingDependencies: Map<string, Set<string>> | undefined;
    for (const item of parsed) {
      const taskId = idByKey.get(item.key) as string;
      const seen = new Set<string>();
      const requested = new Set<string>();
      for (const need of item.needs) {
        let needId: string | undefined;
        if (idByKey.has(need)) needId = idByKey.get(need);
        else if (siblingIds.has(need)) needId = need;
        if (!needId) {
          throw new TaskError(
            `The need "${need}" is not a task of this plan or a sibling`
          );
        }
        if (seen.has(needId)) continue;
        seen.add(needId);
        requested.add(needId);
        if (!newIds.has(taskId)) continue;
        dependencies.push({ taskId, dependsOnTaskId: needId });
        if (newIds.has(needId)) edges.push({ from: taskId, to: needId });
      }
      if (!newIds.has(taskId) && requested.size > 0) {
        if (!existingDependencies) {
          existingDependencies = new Map();
          const existing = (await this.dependencies()
            .select()
            .execute(...args)) as TaskDependency[];
          for (const row of existing) {
            const needs = existingDependencies.get(row.taskId) ?? new Set();
            needs.add(row.dependsOnTaskId);
            existingDependencies.set(row.taskId, needs);
          }
        }
        const current = existingDependencies.get(taskId) ?? new Set<string>();
        const same =
          current.size === requested.size &&
          [...requested].every((needId) => current.has(needId));
        if (!same) {
          throw new TaskError(
            `The open task "${item.title}" already has other needs`
          );
        }
      }
    }
    if (edges.length) {
      const report = findCycle([...newIds], edges);
      if (report.hasCycle) {
        throw new TaskCycleError(
          `A plan cannot wait in a circle: ${report.cycle.join(" -> ")}`
        );
      }
    }
    const written: Array<{ kind: "task" | "dependency"; id: string }> = [];
    const upgraded: Array<{ row: Task; previous: TaskKind | undefined }> = [];
    const storedByKey = new Map<string, Task>();
    const hasCodeItem = parsed.some((item) => item.kind === "code");
    try {
      if (mainDraft) {
        const stored = await this.tasks().create(mainDraft, ...args);
        this.recordTaskEvent({ type: "created", task: this.view(stored) });
        written.push({ kind: "task", id: stored.id });
        parent = stored;
      }
      if (hasCodeItem) {
        // A code subtask turns every task above that was `work` into `code`,
        // up to the main one, so each one gets its own folder on the way up.
        const seen = new Set<string>();
        let cursor: Task | undefined = parent;
        while (
          cursor &&
          !seen.has(cursor.id) &&
          (cursor.kind ?? "work") === "work"
        ) {
          seen.add(cursor.id);
          upgraded.push({ row: cursor, previous: cursor.kind });
          const upgradedRow = new Task({
            ...cursor,
            kind: "code",
            revision: this.nextRevision(cursor),
            updatedAt: now,
          });
          await this.tasks().update(upgradedRow, ...args);
          this.recordWrite(cursor, upgradedRow);
          const parentIdOfCursor: string | undefined = cursor.parentId;
          cursor = parentIdOfCursor
            ? rows.find((row) => row.id === parentIdOfCursor)
            : undefined;
        }
      }
      const parentRow = parent;
      for (const item of parsed) {
        const existing = reused.get(item.key);
        if (existing) storedByKey.set(item.key, existing);
      }
      for (const dependency of dependencies) {
        const id = dependencyId(
          dependency.taskId,
          dependency.dependsOnTaskId
        );
        await this.dependencies().create(
          new TaskDependency({
            id,
            taskId: dependency.taskId,
            dependsOnTaskId: dependency.dependsOnTaskId,
            createdAt: now,
          }),
          ...args
        );
        written.push({ kind: "dependency", id });
      }
      const existingCount = siblings.length;
      const standaloneOrder = (item: TaskPlanItemInput): number => {
        if (!standalone || !item.madeBy) return existingCount;
        let highest = -1;
        for (const row of rows) {
          const made = row.madeBy;
          if (
            made?.workflowId === item.madeBy.workflowId &&
            made.runId === item.madeBy.runId &&
            made.blockId === item.madeBy.blockId &&
            row.order > highest
          ) {
            highest = row.order;
          }
        }
        return highest + 1;
      };
      let index = 0;
      for (const item of parsed) {
        if (storedByKey.has(item.key)) continue;
        const id = idByKey.get(item.key) as string;
        const row = new Task({
          id,
          title: item.title,
          description: item.description,
          status: item.status,
          priority: item.priority,
          projectId: parentRow?.projectId ?? resolvedProjectId,
          workspaceId: parentRow?.workspaceId ?? workspaceId,
          ...(parentRow ? { parentId: parentRow.id } : {}),
          agentProfileId: item.agentProfileId,
          source: parentRow?.source ?? "local",
          order: standaloneOrder(item) + index,
          kind: item.kind,
          revision: 0,
          acceptance: item.acceptance,
          writeScopes: item.writeScopes,
          ...(requesterSessionId ? { requesterSessionId } : {}),
          ...(teamId ? { teamId } : {}),
          worktrees,
          ...(item.madeBy ? { madeBy: item.madeBy } : {}),
          ...(item.chain ? { chain: item.chain } : {}),
          ...(item.chainDepth !== undefined
            ? { chainDepth: item.chainDepth }
            : {}),
          ...(item.estimateMinutes !== undefined
            ? { estimateMinutes: item.estimateMinutes }
            : {}),
          createdAt: now,
          updatedAt: now,
        });
        const stored = await this.tasks().create(row, ...args);
        this.recordTaskEvent({ type: "created", task: this.view(stored) });
        written.push({ kind: "task", id: stored.id });
        storedByKey.set(item.key, stored);
        index += 1;
      }
      this.notify();
      return {
        mainId: parentRow?.id ?? storedByKey.get(parsed[0].key)?.id ?? "",
        tasks: parsed.map((item) =>
          this.view(storedByKey.get(item.key) as Task)
        ),
      };
    } catch (error: unknown) {
      for (const entry of [...written].reverse()) {
        try {
          if (entry.kind === "task") {
            await this.tasks().delete(entry.id, ...args);
          } else {
            await this.dependencies().delete(entry.id, ...args);
          }
        } catch {
          // One failed delete never stops the others or hides the first failure.
        }
      }
      for (const entry of [...upgraded].reverse()) {
        try {
          await this.tasks().update(
            new Task({
              ...entry.row,
              kind: entry.previous,
            }),
            ...args
          );
        } catch {
          // A failed restore never hides the first failure.
        }
      }
      this.notify();
      throw error;
    }
  }

  /**
   * @description Apply a plan again to the subtasks of a task, in one change inside the store queue
   * @summary Reads the subtasks again, makes the difference with {@link diffPlan} and refuses with
   * `409` when the token is not the present one. The new tasks are written as
   * {@link TaskService.plan} writes them (needs first, with the requester, the team and the
   * folders of the task), then the changed ones (a task blocked by a cancelled need goes back to
   * `todo` when its new needs have none cancelled), then the cancelled ones, which take
   * `notice: "due"` when they have a requester. A write that fails puts back what this call
   * wrote, in the inverse order.
   * @param {string} taskId - the task whose subtasks are planned again.
   * @param {string} token - the token of the difference the person saw.
   * @param {PlanTask[]} tasks - the whole new plan.
   * @param {TaskPlanOwner} owner - requester, team and folders given to the new tasks.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskReplanResult>} how many were added and the direct subtasks after the change.
   * @throws {TaskTransitionError} (409) when the task ended or the token is not the present one.
   * @throws {TaskError} (400) when the request is malformed.
   * @throws {TaskCycleError} (422) when a need cannot be resolved.
   * @category Tasks
   */
  async replan(
    taskId: string,
    token: string,
    tasks: PlanTask[],
    owner: TaskPlanOwner,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskReplanResult> {
    return this.enqueue(async () => {
      const parent = await this.row(taskId, ...args);
      if (parent.status === "done" || parent.status === "cancelled") {
        throw new TaskTransitionError(
          `Task "${taskId}" ended and cannot be planned again`
        );
      }
      if (!owner || typeof owner !== "object") {
        throw new TaskError("A plan needs its owner");
      }
      const requesterSessionId = optionalText(
        owner.requesterSessionId,
        "requesterSessionId",
        120
      );
      const teamId = optionalText(owner.teamId, "teamId", 120);
      const workspaceId = optionalText(owner.workspaceId, "workspaceId", 120);
      if (typeof owner.worktrees !== "boolean") {
        throw new TaskError("worktrees must be a boolean");
      }
      let resolvedProjectId: string | undefined;
      const projectWorkspace = parent.workspaceId ?? workspaceId;
      if (!parent.projectId && projectWorkspace) {
        const projects = Service.get<ProjectService>("harness-projects");
        resolvedProjectId = await projects.projectOf(
          { workspaceId: projectWorkspace },
          ...args
        );
      }
      const rows = (await this.tasks().select().execute(...args)) as Task[];
      const byId = new Map(rows.map((row) => [row.id, row]));
      const allDeps = (await this.dependencies()
        .select()
        .execute(...args)) as TaskDependency[];
      const current = rows
        .filter((row) => row.parentId === taskId && row.status !== "cancelled")
        .sort(
          (left, right) =>
            left.order - right.order ||
            left.createdAt - right.createdAt ||
            left.id.localeCompare(right.id)
        )
        .map((row) => ({
          ...this.view(row),
          needs: allDeps
            .filter((dep) => dep.taskId === row.id)
            .map((dep) => byId.get(dep.dependsOnTaskId)?.title)
            .filter((title): title is string => typeof title === "string"),
          hasSubtasks: rows.some((other) => other.parentId === row.id),
        }));
      const diff = diffPlan(current, tasks);
      if (token !== diff.token) {
        throw new TaskTransitionError(
          "The tasks changed meanwhile. Look at the difference again."
        );
      }
      const now = Date.now();
      const cancelledIds = new Set(diff.cancel.map((entry) => entry.id));
      const addIds = diff.add.map(() => randomUUID());
      const titleToId = new Map<string, string>();
      const register = (title: string, id: string): void => {
        const key = title.trim().toLowerCase();
        if (!titleToId.has(key)) titleToId.set(key, id);
      };
      for (const row of current) {
        if (!cancelledIds.has(row.id)) register(row.title, row.id);
      }
      for (const entry of diff.change) register(entry.title, entry.id);
      diff.add.forEach((item, index) => register(item.title, addIds[index]));
      const resolveNeeds = (item: PlanTask): string[] => {
        const ids: string[] = [];
        for (const title of item.needs ?? []) {
          const id = titleToId.get(String(title).trim().toLowerCase());
          if (!id) {
            throw new TaskCycleError(
              `The need "${title}" is not a task of this plan or a task that is kept`
            );
          }
          if (!ids.includes(id)) ids.push(id);
        }
        return ids;
      };
      const written: Array<{ kind: "task" | "dependency"; id: string }> = [];
      const restored: Array<{ previous: Task; row: Task }> = [];
      const restoreDeps = new Map<string, TaskDependency>();
      try {
        for (let index = 0; index < diff.add.length; index += 1) {
          const id = addIds[index];
          for (const needId of resolveNeeds(diff.add[index])) {
            const depId = dependencyId(id, needId);
            await this.dependencies().create(
              new TaskDependency({
                id: depId,
                taskId: id,
                dependsOnTaskId: needId,
                createdAt: now,
              }),
              ...args
            );
            written.push({ kind: "dependency", id: depId });
          }
        }
        if (diff.add.some((item) => item.kind === "code")) {
          const seen = new Set<string>();
          let cursor: Task | undefined = parent;
          while (
            cursor &&
            !seen.has(cursor.id) &&
            (cursor.kind ?? "work") === "work"
          ) {
            seen.add(cursor.id);
            const next = new Task({
              ...cursor,
              kind: "code",
              revision: this.nextRevision(cursor),
              updatedAt: now,
            });
            await this.tasks().update(next, ...args);
            this.recordWrite(cursor, next);
            restored.push({ previous: cursor, row: next });
            const above: string | undefined = cursor.parentId;
            cursor = above ? byId.get(above) : undefined;
          }
        }
        const siblings = rows.filter((row) => row.parentId === taskId);
        let order = siblings.length;
        for (let index = 0; index < diff.add.length; index += 1) {
          const item = diff.add[index];
          const id = addIds[index];
          const row = new Task({
            id,
            title: item.title,
            description: item.description,
            status: "todo",
            priority: item.priority ?? DEFAULT_PRIORITY,
            projectId: parent.projectId ?? resolvedProjectId,
            workspaceId: parent.workspaceId ?? workspaceId,
            parentId: taskId,
            agentProfileId: item.agentProfileId,
            source: parent.source ?? "local",
            order,
            kind: item.kind ?? "work",
            revision: 0,
            acceptance: item.acceptance ?? [],
            ...(item.writes !== undefined ? { writeScopes: item.writes } : {}),
            requesterSessionId,
            teamId,
            worktrees: owner.worktrees,
            ...(item.estimateMinutes !== undefined
              ? { estimateMinutes: item.estimateMinutes }
              : {}),
            createdAt: now,
            updatedAt: now,
          });
          const stored = await this.tasks().create(row, ...args);
          this.recordTaskEvent({ type: "created", task: this.view(stored) });
          written.push({ kind: "task", id: stored.id });
          order += 1;
        }
        for (const entry of diff.change) {
          const before = byId.get(entry.id);
          if (!before) {
            throw new TaskNotFoundError(`Task "${entry.id}" was not found`);
          }
          const after = entry.after;
          const previousNeeds = allDeps
            .filter((dep) => dep.taskId === before.id)
            .map((dep) => dep.dependsOnTaskId);
          const desiredNeeds =
            after.needs !== undefined
              ? resolveNeeds({ title: entry.title, needs: after.needs ?? [] })
              : previousNeeds;
          for (const needId of desiredNeeds) {
            if (previousNeeds.includes(needId)) continue;
            const depId = dependencyId(before.id, needId);
            await this.dependencies().create(
              new TaskDependency({
                id: depId,
                taskId: before.id,
                dependsOnTaskId: needId,
                createdAt: now,
              }),
              ...args
            );
            written.push({ kind: "dependency", id: depId });
          }
          for (const needId of previousNeeds) {
            if (desiredNeeds.includes(needId)) continue;
            const depId = dependencyId(before.id, needId);
            const existing = allDeps.find((dep) => dep.id === depId);
            if (existing) restoreDeps.set(depId, existing);
            await this.dependencies().delete(depId, ...args);
          }
          const patch: Record<string, unknown> = {};
          if (after.title !== undefined) patch.title = after.title;
          if (after.description !== undefined)
            patch.description = after.description;
          if (after.agentProfileId !== undefined)
            patch.agentProfileId = after.agentProfileId;
          if (after.acceptance !== undefined)
            patch.acceptance = after.acceptance ?? [];
          if (after.kind !== undefined) patch.kind = after.kind ?? "work";
          if (after.writes !== undefined) patch.writeScopes = after.writes;
          if (after.priority !== undefined) patch.priority = after.priority;
          if (after.estimateMinutes !== undefined)
            patch.estimateMinutes = after.estimateMinutes;
          const blockedByCancelled =
            before.status === "blocked" &&
            before.waiting?.on === "task" &&
            typeof before.waiting.who === "string" &&
            (cancelledIds.has(before.waiting.who) ||
              byId.get(before.waiting.who)?.status === "cancelled");
          const noneCancelled = desiredNeeds.every(
            (id) => !cancelledIds.has(id) && byId.get(id)?.status !== "cancelled"
          );
          if (blockedByCancelled && noneCancelled) {
            patch.status = "todo";
            patch.waiting = null;
            patch.columnId = keptColumn(before, "todo");
          }
          const next = new Task({
            ...before,
            ...patch,
            revision: this.nextRevision(before),
            updatedAt: now,
          });
          await this.tasks().update(next, ...args);
          this.recordWrite(before, next);
          restored.push({ previous: before, row: next });
        }
        for (const entry of diff.cancel) {
          const before = byId.get(entry.id);
          if (!before) continue;
          const next = new Task({
            ...before,
            status: "cancelled",
            columnId: keptColumn(before, "cancelled"),
            holder: clearedValue(before.holder, undefined),
            waiting: clearedValue(before.waiting, undefined),
            ...(before.requesterSessionId ? { notice: "due" } : {}),
            revision: this.nextRevision(before),
            updatedAt: now,
          });
          await this.tasks().update(next, ...args);
          this.recordWrite(before, next);
          restored.push({ previous: before, row: next });
        }
        this.notify();
      } catch (error: unknown) {
        for (const entry of [...written].reverse()) {
          try {
            if (entry.kind === "task") {
              await this.tasks().delete(entry.id, ...args);
            } else {
              await this.dependencies().delete(entry.id, ...args);
            }
          } catch {
            // One failed delete never stops the others or hides the first failure.
          }
        }
        for (const dep of restoreDeps.values()) {
          try {
            await this.dependencies().create(dep, ...args);
          } catch {
            // A failed restore never hides the first failure.
          }
        }
        for (const entry of [...restored].reverse()) {
          try {
            await this.tasks().update(entry.previous, ...args);
          } catch {
            // A failed restore never hides the first failure.
          }
        }
        this.notify();
        throw error;
      }
      const afterRows = ((await this.tasks().select().execute(...args)) as Task[])
        .filter((row) => row.parentId === taskId && row.status !== "cancelled")
        .sort(
          (left, right) =>
            left.order - right.order ||
            left.createdAt - right.createdAt ||
            left.id.localeCompare(right.id)
        );
      return {
        taskId,
        added: diff.add.length,
        tasks: afterRows.map((row) => this.view(row)),
      };
    });
  }

  /**
   * @description Patch mutable task fields.
   * @summary Every supplied field replaces the stored value; an omitted field
   * keeps the current value. A supplied `projectId` is normalized and persisted,
   * which lets board intake attribute an existing row to a project. A supplied
   * `comments`, `budgetUsd` or `budgetTokens` with `null` clears that field. A
   * change whose `expectedRevision` is not the present one is refused with 409.
   * A supplied `status` goes through the transition gate.
   * @param {string} id - task id.
   * @param {UpdateTaskRequest} patch - fields to change; a supplied `projectId`
   * is persisted, an omitted one is left unchanged.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the updated task.
   */
  async update(
    id: string,
    patch: UpdateTaskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.enqueue(() => this.updateRow(id, patch, ...args));
  }

  private async updateRow(
    id: string,
    patch: UpdateTaskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const current = await this.row(id, ...args);
    this.assertRevision(id, current, patch.expectedRevision);
    if (
      patch.afterMerge !== undefined &&
      (current.status === "done" || current.status === "cancelled")
    ) {
      throw new TaskTransitionError(
        `Task "${id}" ended and cannot change its after-merge choice`
      );
    }
    if (patch.status && patch.status !== current.status) {
      return this.transitionRow(id, patch.status, ...args);
    }
    const projectId =
      patch.projectId === undefined
        ? current.projectId
        : optionalText(patch.projectId, "projectId", 120);
    const workspaceId =
      patch.workspaceId === undefined
        ? current.workspaceId
        : optionalText(patch.workspaceId, "workspaceId", 120);
    await this.assertProjectWorkspace(projectId, workspaceId, ...args);
    const next = new Task({
      ...current,
      title:
        patch.title === undefined
          ? current.title
          : text(patch.title, "title", 240),
      description:
        patch.description === undefined
          ? current.description
          : optionalText(patch.description, "description", 20000),
      projectId,
      workspaceId,
      priority:
        patch.priority === undefined
          ? current.priority
          : priority(patch.priority),
      assignee:
        patch.assignee === undefined
          ? current.assignee
          : optionalText(patch.assignee, "assignee", 120),
      branch:
        patch.branch === undefined
          ? current.branch
          : optionalText(patch.branch, "branch", 240),
      externalId:
        patch.externalId === undefined
          ? current.externalId
          : optionalText(patch.externalId, "externalId", 240),
      externalStatus:
        patch.externalStatus === undefined
          ? current.externalStatus
          : optionalText(patch.externalStatus, "externalStatus", 240),
      acceptance:
        patch.acceptance === undefined
          ? current.acceptance
          : stringList(patch.acceptance, "acceptance"),
      labels:
        patch.labels === undefined ? current.labels : labelsValue(patch.labels),
      comments: clearedValue(
        current.comments,
        patch.comments === undefined
          ? current.comments
          : patch.comments === null
            ? undefined
            : countValue(patch.comments, "comments")
      ),
      budgetUsd: clearedValue(
        current.budgetUsd,
        patch.budgetUsd === undefined
          ? current.budgetUsd
          : budgetUsd(patch.budgetUsd)
      ),
      budgetTokens: clearedValue(
        current.budgetTokens,
        patch.budgetTokens === undefined
          ? current.budgetTokens
          : budgetTokens(patch.budgetTokens)
      ),
      afterMerge: clearedValue(
        current.afterMerge,
        patch.afterMerge === undefined
          ? current.afterMerge
          : afterMergeValue(patch.afterMerge)
      ),
      revision: this.nextRevision(current),
      updatedAt: Date.now(),
    });
    const updated = await this.write(next, ...args);
    return this.view(updated);
  }

  /**
   * @description Persist validated routing links on a task.
   * @summary Route assignments are written here (not through the generic
   * patch path) so the routing service can validate `agentProfileId`,
   * `workflowId`, and `sessionId` against their owning services before they
   * are stored. Passing `null` clears a field; omitting it leaves it unchanged.
   * @param {string} id - task id.
   * @param {SetTaskRouteRequest} patch - routing fields to set or clear.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the updated task.
   * @throws {TaskNotFoundError} when the id is unknown.
   */
  async setRoute(
    id: string,
    patch: SetTaskRouteRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.enqueue(() => this.setRouteRow(id, patch, ...args));
  }

  /**
   * @description Change the task above a task, in one change inside the queue
   * @summary Reads every task, the dependency rows and the revision again; an
   * old revision is refused with `409`, and the optional check receives the
   * fresh picture and refuses the move with `409` and its reason. The requester
   * of the task becomes the one given (`null` clears it), the revision grows by
   * one and the stored answer is the view of the task after the change.
   * @param {string} id - task id.
   * @param {string | null} parentId - the new task above, or `null` for the top.
   * @param {SetParentOptions} options - the revision read and the new requester.
   * @param {SetParentCheck} [check] - refusal reason for the fresh picture.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the updated task.
   * @throws {TaskNotFoundError} (404) when the task or the new parent is unknown.
   * @throws {TaskTransitionError} (409) when the revision is old, the new parent is the task itself or the check refuses.
   * @throws {TaskError} (400) when the request is malformed.
   */
  async setParent(
    id: string,
    parentId: string | null,
    options: SetParentOptions,
    check?: SetParentCheck,
    ...args: MaybeContextualArg<any>[]
  ): Promise<TaskView> {
    return this.enqueue(async () => {
      if (!options || typeof options !== "object") {
        throw new TaskError("A parent change is required");
      }
      let nextParent: string | null = null;
      if (parentId !== null && parentId !== undefined) {
        const trimmed =
          typeof parentId === "string" ? parentId.trim() : "";
        if (!trimmed.length || trimmed.length > 120) {
          throw new TaskError("parentId must be a task id or null");
        }
        nextParent = trimmed;
      }
      if (
        typeof options.revision !== "number" ||
        !Number.isInteger(options.revision)
      ) {
        throw new TaskError("revision must be a whole number");
      }
      const rows = (await this.tasks().select().execute(...args)) as Task[];
      const current = rows.find((row) => row.id === id);
      if (!current) {
        throw new TaskNotFoundError(`Task "${String(id)}" was not found`);
      }
      const present = current.revision ?? 0;
      if (options.revision !== present) {
        throw new TaskTransitionError(
          `Task "${id}" changed: revision ${options.revision} is now ${present}`
        );
      }
      let parentRow: Task | undefined;
      if (nextParent === id) {
        throw new TaskTransitionError("A task cannot be under itself");
      }
      if (nextParent) {
        parentRow = rows.find((row) => row.id === nextParent);
        if (!parentRow) {
          throw new TaskNotFoundError(
            `Task "${nextParent}" was not found`
          );
        }
      }
      if (check) {
        const allDeps = (await this.dependencies()
          .select()
          .execute(...args)) as TaskDependency[];
        const ids = new Set(rows.map((row) => row.id));
        const edges: TaskGraphEdge[] = [];
        for (const row of rows) {
          if (row.parentId && ids.has(row.parentId)) {
            edges.push({
              id: `decomposes:${row.parentId}->${row.id}`,
              from: row.parentId,
              to: row.id,
              kind: "decomposes" as TaskEdgeKind,
            });
          }
        }
        for (const dep of allDeps) {
          if (ids.has(dep.taskId) && ids.has(dep.dependsOnTaskId)) {
            edges.push({
              id: dependencyId(dep.taskId, dep.dependsOnTaskId),
              from: dep.taskId,
              to: dep.dependsOnTaskId,
              kind: "depends" as TaskEdgeKind,
            });
          }
        }
        const reason = await check({
          task: this.view(current),
          parent: parentRow ? this.view(parentRow) : null,
          tasks: rows.map((row) => this.view(row)),
          edges,
        });
        if (reason) {
          throw new TaskTransitionError(reason);
        }
      }
      const requesterSessionId =
        options.requesterSessionId === undefined
          ? current.requesterSessionId
          : options.requesterSessionId === null
            ? undefined
            : optionalText(
                options.requesterSessionId,
                "requesterSessionId",
                120
              );
      const next = new Task({
        ...current,
        parentId: nextParent ?? (null as unknown as string),
        requesterSessionId: clearedValue(
          current.requesterSessionId,
          requesterSessionId
        ),
        revision: this.nextRevision(current),
        updatedAt: Date.now(),
      });
      return this.view(await this.write(next, ...args));
    });
  }

  private async setRouteRow(
    id: string,
    patch: SetTaskRouteRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const current = await this.row(id, ...args);
    const next = new Task({
      ...current,
      agentProfileId: nullableRoute(
        patch.agentProfileId === undefined
          ? current.agentProfileId
          : patch.agentProfileId,
        "agentProfileId",
        120
      ),
      workflowId: nullableRoute(
        patch.workflowId === undefined ? current.workflowId : patch.workflowId,
        "workflowId",
        120
      ),
      sessionId: nullableRoute(
        patch.sessionId === undefined ? current.sessionId : patch.sessionId,
        "sessionId",
        120
      ),
      runId: nullableRoute(
        patch.runId === undefined ? current.runId : patch.runId,
        "runId",
        120
      ),
      revision: this.nextRevision(current),
      updatedAt: Date.now(),
    } as any);
    const updated = await this.write(next, ...args);
    return this.view(updated);
  }

  /**
   * @description Apply a validated status transition.
   * @summary Enforces {@link ALLOWED_TRANSITIONS}; moving to `done` is refused
   * while a child task is still open. A move to `blocked` by the person names
   * the person, leaving `blocked` or `in_review` clears `waiting`, and `done`
   * or `cancelled` clear `holder` and `waiting`.
   * @param {string} id - task id.
   * @param {TaskStatus} target - next status.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the updated task.
   * @throws {TaskTransitionError} when the transition is not allowed.
   */
  async transition(
    id: string,
    target: TaskStatus,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.enqueue(() => this.transitionRow(id, target, ...args));
  }

  /**
   * @description Store the chosen column of a card, keeping its status
   * @summary Runs inside the store queue. The stored status must be the one
   * the caller saw; otherwise the change is refused with `409` and nothing is
   * written. With `why`, a `blocked` card waiting for the person also stores
   * the reason. The revision grows by one and the listeners are told.
   * @param {string} id - task id.
   * @param {{ columnId: string; status: TaskStatus; why?: string }} place - the column and the status it was chosen for.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the updated task.
   * @throws {TaskTransitionError} (409) when the stored status differs from `place.status`.
   */
  async place(
    id: string,
    place: { columnId: string; status: TaskStatus; why?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.enqueue(async () => {
      if (!place || typeof place !== "object") {
        throw new TaskError("A column place is required");
      }
      const columnId = text(place.columnId, "columnId", 120);
      const target = status(place.status);
      const why = optionalText(place.why, "why", 240);
      const current = await this.row(id, ...args);
      if (current.status !== target) {
        throw new TaskTransitionError("The card changed meanwhile");
      }
      const waiting =
        why !== undefined &&
        current.status === "blocked" &&
        current.waiting?.who === "person"
          ? { ...current.waiting, why }
          : current.waiting;
      const next = new Task({
        ...current,
        columnId,
        waiting,
        revision: this.nextRevision(current),
        updatedAt: Date.now(),
      });
      return this.view(await this.write(next, ...args));
    });
  }

  /**
   * @description Refuse closing a task while a child task is still open
   * @summary The check {@link transition} applies before it writes `done`, exposed so the
   * task flow can ask it before it stops a run.
   * @param {string} id - task id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @throws {TaskTransitionError} when a child task is neither done nor cancelled.
   */
  async assertCompletable(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const openChildren = ((await this.tasks()
      .select()
      .execute(...args)) as Task[]).filter(
      (row) => row.parentId === id && !TERMINAL.has(row.status)
    );
    if (openChildren.length) {
      throw new TaskTransitionError(
        `Task "${id}" has ${openChildren.length} open child task(s) and cannot be marked done`
      );
    }
  }

  private async transitionRow(
    id: string,
    target: TaskStatus,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const current = await this.row(id, ...args);
    const nextStatus = status(target);
    if (nextStatus === current.status) return this.view(current);
    if (!ALLOWED_TRANSITIONS[current.status].includes(nextStatus)) {
      throw new TaskTransitionError(
        `Task "${id}" cannot move from ${current.status} to ${nextStatus}`
      );
    }
    if (nextStatus === "done") {
      await this.assertCompletable(id, ...args);
    }
    let waiting: TaskWaiting | undefined = current.waiting;
    let holder: string | undefined = current.holder;
    if (nextStatus === "blocked") {
      waiting = { ...DEFAULT_WAITING };
    } else if (current.status === "blocked" || current.status === "in_review") {
      waiting = undefined;
    }
    if (nextStatus === "done" || nextStatus === "cancelled") {
      holder = undefined;
      waiting = undefined;
    }
    if (nextStatus === "blocked" && !waiting?.who) {
      throw new TaskError("A blocked task names who unblocks it");
    }
    const now = Date.now();
    const startedAt =
      current.status === nextStatus
        ? current.startedAt
        : nextStatus === "in_progress"
          ? now
          : undefined;
    const workedMs =
      current.status === "in_progress" &&
      nextStatus !== "in_progress" &&
      current.startedAt !== undefined
        ? (current.workedMs ?? 0) + Math.max(0, now - current.startedAt)
        : current.workedMs;
    const standing =
      nextStatus === "in_progress" && current.status !== "in_progress"
        ? undefined
        : current.standing;
    const next = new Task({
      ...current,
      status: nextStatus,
      columnId: keptColumn(current, nextStatus),
      startedAt: clearedValue(current.startedAt, startedAt),
      workedMs: clearedValue(current.workedMs, workedMs),
      standing: clearedValue(current.standing, standing),
      waiting: clearedValue(current.waiting, waiting),
      holder: clearedValue(current.holder, holder),
      ...(nextStatus === "done"
        ? { doneAt: current.doneAt ?? Date.now() }
        : {}),
      revision: this.nextRevision(current),
      updatedAt: now,
    });
    const updated = await this.write(next, ...args);
    return this.view(updated);
  }

  /**
   * @description Takes a task for one run.
   * @summary Succeeds only from one of `from` and while nobody holds it. Writes
   * only `holder`; the status stays, and `settle` changes it after the run began.
   * @param {string} id - task id.
   * @param {object} claim - who takes the task and the statuses it may be claimed from.
   * @param {string} claim.holder - the holder that takes the task.
   * @param {readonly TaskStatus[]} claim.from - statuses the claim is allowed from.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the claimed task.
   * @throws {TaskTransitionError} when the task is held or its status is not in `from`.
   */
  async claim(
    id: string,
    claim: { holder: string; from: readonly TaskStatus[] },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.enqueue(async () => {
      const holder = text(claim?.holder, "holder", 120);
      const current = await this.row(id, ...args);
      if (current.holder) {
        throw new TaskTransitionError(
          `Task "${id}" is already held by "${current.holder}"`
        );
      }
      if (!claim?.from?.includes(current.status)) {
        throw new TaskTransitionError(
          `Task "${id}" cannot be claimed from ${current.status}`
        );
      }
      const next = new Task({
        ...current,
        holder,
        revision: this.nextRevision(current),
        updatedAt: Date.now(),
      });
      return this.view(await this.write(next, ...args));
    });
  }

  /**
   * @description Frees a task only for who holds it.
   * @summary A holder that is not the present one changes nothing and answers `false`.
   * @param {string} id - task id.
   * @param {string} holder - who asks to be released.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<boolean>} whether the holder was released.
   */
  async release(
    id: string,
    holder: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    return this.enqueue(async () => {
      const key = text(holder, "holder", 120);
      const current = await this.row(id, ...args);
      if (current.holder !== key) return false;
      const next = new Task({
        ...current,
        holder: clearedValue(current.holder, undefined),
        revision: this.nextRevision(current),
        updatedAt: Date.now(),
      });
      await this.write(next, ...args);
      return true;
    });
  }

  /**
   * @description Put finished cards away from the board, or bring them back
   * @summary Only cards `done` or `cancelled` go, with every finished subtask below them; a card with an open card below it is left. Bringing back clears the stamp of the cards named and of the cards below them. Answers how many cards changed.
   * @param {string[]} ids - cards to put away or bring back.
   * @param {boolean} archived - `true` puts away, `false` brings back.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<number>} how many cards changed.
   * @throws {TaskError} (400) when `archived` is not a boolean.
   */
  async archive(
    ids: string[],
    archived: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    if (typeof archived !== "boolean") {
      throw new TaskError("archived must be a boolean");
    }
    return this.enqueue(async () => {
      const wanted = Array.isArray(ids)
        ? [...new Set(ids.map((id) => String(id ?? "").trim()).filter(Boolean))]
        : [];
      if (!wanted.length) return 0;
      const rows = (await this.tasks().select().execute(...args)) as Task[];
      const byId = new Map(rows.map((row) => [row.id, row]));
      const children = new Map<string, Task[]>();
      for (const row of rows) {
        if (!row.parentId) continue;
        const entry = children.get(row.parentId) ?? [];
        entry.push(row);
        children.set(row.parentId, entry);
      }
      const changed = new Set<string>();
      const now = Date.now();
      const collectFinished = (row: Task, target: Set<string>): boolean => {
        if (row.status !== "done" && row.status !== "cancelled") return false;
        for (const child of children.get(row.id) ?? []) {
          if (!collectFinished(child, target)) return false;
        }
        target.add(row.id);
        return true;
      };
      const collectBelow = (row: Task): void => {
        changed.add(row.id);
        for (const child of children.get(row.id) ?? []) collectBelow(child);
      };
      if (archived) {
        for (const id of wanted) {
          const row = byId.get(id);
          if (!row) continue;
          if (row.archivedAt !== undefined && row.archivedAt !== null) continue;
          const trial = new Set<string>();
          if (collectFinished(row, trial)) {
            for (const card of trial) changed.add(card);
          }
        }
      } else {
        for (const id of wanted) {
          const row = byId.get(id);
          if (row) collectBelow(row);
        }
      }
      let count = 0;
      for (const id of changed) {
        const row = byId.get(id);
        if (!row) continue;
        if (archived) {
          if (row.archivedAt !== undefined && row.archivedAt !== null) continue;
        } else if (row.archivedAt === undefined || row.archivedAt === null) {
          continue;
        }
        const next = new Task({
          ...row,
          archivedAt: archived ? now : (null as unknown as undefined),
          revision: this.nextRevision(row),
          updatedAt: now,
        });
        await this.write(next, ...args);
        count += 1;
      }
      return count;
    });
  }

  /**
   * @description Changes fields the program owns, in the same step as an optional status.
   * @summary Obeys {@link PROGRAM_TRANSITIONS}; `expectedRevision` and
   * `expectedHolder` refuse the write when the stored task differs. `null`
   * clears a field and `undefined` leaves it unchanged; a settle that puts a
   * task `in_progress` always clears `waiting`; `finished` carries or clears
   * the summary of what a finished task changed.
   * @param {string} id - task id.
   * @param {TaskSettlePatch} patch - fields the program owns.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView>} the updated task.
   * @throws {TaskTransitionError} on a refused transition, revision or holder.
   * @throws {TaskError} (400) when a task is blocked with nobody to unblock it.
   */
  async settle(
    id: string,
    patch: TaskSettlePatch,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    return this.enqueue(async () => {
      if (!patch || typeof patch !== "object") {
        throw new TaskError("A settle patch is required");
      }
      const current = await this.row(id, ...args);
      this.assertRevision(id, current, patch.expectedRevision);
      if (patch.expectedHolder !== undefined) {
        if ((current.holder ?? null) !== patch.expectedHolder) {
          throw new TaskTransitionError(
            `Task "${id}" is held by "${current.holder ?? "nobody"}"`
          );
        }
      }
      const nextStatus =
        patch.status === undefined ? current.status : status(patch.status);
      const nextKind =
        patch.kind === undefined
          ? current.kind
          : patch.kind === null
            ? undefined
            : kindValue(patch.kind);
      if (nextStatus !== current.status) {
        let allowed = PROGRAM_TRANSITIONS[current.status].includes(nextStatus);
        if (current.status === "in_progress" && nextStatus === "done") {
          const kind = nextKind ?? "work";
          allowed = kind === "consult" || kind === "talk";
        }
        if (current.status === "todo" && nextStatus === "done") {
          allowed = (nextKind ?? "work") === "talk";
        }
        if (!allowed) {
          throw new TaskTransitionError(
            `Task "${id}" cannot move from ${current.status} to ${nextStatus}`
          );
        }
      }
      let waiting: TaskWaiting | undefined =
        patch.waiting === undefined
          ? current.waiting
          : patch.waiting === null
            ? undefined
            : patch.waiting;
      let holder: string | undefined =
        patch.holder === undefined
          ? current.holder
          : patch.holder === null
            ? undefined
            : text(patch.holder, "holder", 120);
      const runId =
        patch.runId === undefined
          ? current.runId
          : patch.runId === null
            ? undefined
            : optionalText(patch.runId, "runId", 120);
      const sessionId =
        patch.sessionId === undefined
          ? current.sessionId
          : patch.sessionId === null
            ? undefined
            : optionalText(patch.sessionId, "sessionId", 120);
      const agentProfileId =
        patch.agentProfileId === undefined
          ? current.agentProfileId
          : patch.agentProfileId === null
            ? undefined
            : optionalText(patch.agentProfileId, "agentProfileId", 120);
      const workflowId =
        patch.workflowId === undefined
          ? current.workflowId
          : patch.workflowId === null
            ? undefined
            : optionalText(patch.workflowId, "workflowId", 120);
      const requesterSessionId =
        patch.requesterSessionId === undefined
          ? current.requesterSessionId
          : patch.requesterSessionId === null
            ? undefined
            : optionalText(patch.requesterSessionId, "requesterSessionId", 120);
      const teamId =
        patch.teamId === undefined
          ? current.teamId
          : patch.teamId === null
            ? undefined
            : optionalText(patch.teamId, "teamId", 120);
      const notice =
        patch.notice === undefined
          ? current.notice
          : patch.notice === null
            ? undefined
            : noticeValue(patch.notice);
      const quiet =
        patch.quiet === undefined
          ? current.quiet
          : patch.quiet === null
            ? undefined
            : patch.quiet;
      if (quiet !== undefined && typeof quiet !== "boolean") {
        throw new TaskError("quiet must be a boolean");
      }
      // The one place that gives `due` gives `sent` to a card with `quiet`.
      const effectiveNotice =
        notice === "due" && quiet === true ? "sent" : notice;
      let stoppedBy =
        patch.stoppedBy === undefined
          ? current.stoppedBy
          : patch.stoppedBy === null
            ? undefined
            : stoppedByValue(patch.stoppedBy);
      const endedBy =
        patch.endedBy === undefined
          ? current.endedBy
          : patch.endedBy === null
            ? undefined
            : endedByValue(patch.endedBy);
      const worktrees =
        patch.worktrees === undefined
          ? current.worktrees
          : patch.worktrees === null
            ? undefined
            : patch.worktrees;
      const notesToldAt =
        patch.notesToldAt === undefined
          ? current.notesToldAt
          : patch.notesToldAt === null
            ? undefined
            : countValue(patch.notesToldAt, "notesToldAt");
      if (worktrees !== undefined && typeof worktrees !== "boolean") {
        throw new TaskError("worktrees must be a boolean");
      }
      const afterMerge =
        patch.afterMerge === undefined
          ? current.afterMerge
          : afterMergeValue(patch.afterMerge);
      const folderKept =
        patch.folderKept === undefined
          ? current.folderKept
          : folderKeptValue(patch.folderKept);
      const worktree =
        patch.worktree === undefined
          ? current.worktree
          : patch.worktree === null
            ? undefined
            : patch.worktree;
      const pullRequest =
        patch.pullRequest === undefined
          ? current.pullRequest
          : pullRequestValue(patch.pullRequest);
      const finished =
        patch.finished === undefined
          ? current.finished
          : patch.finished === null
            ? undefined
            : patch.finished;
      const branch =
        patch.branch === undefined
          ? current.branch
          : patch.branch === null
            ? undefined
            : optionalText(patch.branch, "branch", 240);
      const attempts =
        patch.attempts === undefined
          ? current.attempts
          : patch.attempts === null
            ? undefined
            : countValue(patch.attempts, "attempts");
      const rounds =
        patch.rounds === undefined
          ? current.rounds
          : patch.rounds === null
            ? undefined
            : countValue(patch.rounds, "rounds");
      if (
        nextStatus !== current.status &&
        (current.status === "blocked" || current.status === "in_review") &&
        patch.waiting === undefined
      ) {
        waiting = undefined;
      }
      if (nextStatus === "in_progress" && patch.waiting === undefined) {
        waiting = undefined;
      }
      if (nextStatus === "done" || nextStatus === "cancelled") {
        holder = undefined;
        waiting = undefined;
      }
      if (
        nextStatus === "in_progress" ||
        nextStatus === "done" ||
        nextStatus === "cancelled"
      ) {
        stoppedBy = undefined;
      }
      if (nextStatus === "blocked" && !waiting?.who) {
        throw new TaskError("A blocked task names who unblocks it");
      }
      const now = Date.now();
      const startedAt =
        current.status === nextStatus
          ? current.startedAt
          : nextStatus === "in_progress"
            ? now
            : undefined;
      const workedMs =
        current.status === "in_progress" &&
        nextStatus !== "in_progress" &&
        current.startedAt !== undefined
          ? (current.workedMs ?? 0) + Math.max(0, now - current.startedAt)
          : current.workedMs;
      const freshStart =
        nextStatus === "in_progress" && current.status !== "in_progress";
      const standing = freshStart
        ? undefined
        : await this.standingOf(current, current.startedAt, ...args);
      const next = new Task({
        ...current,
        status: nextStatus,
        columnId: keptColumn(current, nextStatus),
        startedAt: clearedValue(current.startedAt, startedAt),
        workedMs: clearedValue(current.workedMs, workedMs),
        standing: clearedValue(current.standing, standing),
        waiting: clearedValue(current.waiting, waiting),
        holder: clearedValue(current.holder, holder),
        runId: clearedValue(current.runId, runId),
        sessionId: clearedValue(current.sessionId, sessionId),
        agentProfileId: clearedValue(current.agentProfileId, agentProfileId),
        workflowId: clearedValue(current.workflowId, workflowId),
        requesterSessionId: clearedValue(
          current.requesterSessionId,
          requesterSessionId
        ),
        teamId: clearedValue(current.teamId, teamId),
        notice: clearedValue(current.notice, effectiveNotice),
        notesToldAt: clearedValue(current.notesToldAt, notesToldAt),
        quiet: clearedValue(current.quiet, quiet),
        stoppedBy: clearedValue(current.stoppedBy, stoppedBy),
        endedBy: clearedValue(current.endedBy, endedBy),
        worktrees: clearedValue(current.worktrees, worktrees),
        afterMerge: clearedValue(current.afterMerge, afterMerge),
        folderKept: clearedValue(current.folderKept, folderKept),
        worktree: clearedValue(current.worktree, worktree),
        pullRequest: clearedValue(current.pullRequest, pullRequest),
        finished: clearedValue(current.finished, finished),
        branch: clearedValue(current.branch, branch),
        attempts: clearedValue(current.attempts, attempts),
        rounds: clearedValue(current.rounds, rounds),
        kind: clearedValue(current.kind, nextKind),
        ...(nextStatus === "done"
          ? { doneAt: current.doneAt ?? Date.now() }
          : {}),
        revision: this.nextRevision(current),
        updatedAt: now,
      });
      return this.view(await this.write(next, ...args));
    });
  }

  /**
   * @description Adds one row to the thread of a task.
   * @summary An id that exists answers the stored row and adds nothing. A `report`
   * takes up to 200000 characters; a longer one is cut in the middle with a line
   * that says how much was left out. A `verdict` takes the same rule. Any other
   * row is at most 20000 characters.
   * @param {Omit<TaskMessageView, "id" | "createdAt"> & { id?: string }} message - the row to say.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskMessageView>} the stored row.
   */
  async say(
    message: Omit<TaskMessageView, "id" | "createdAt"> & { id?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView> {
    return this.enqueue(async () => {
      if (!message || typeof message !== "object") {
        throw new TaskError("A task message is required");
      }
      const id =
        message.id === undefined ? undefined : text(message.id, "id", 120);
      if (id) {
        const existing = await this.findMessage(id, ...args);
        if (existing) return this.messageView(existing);
      }
      const taskId = text(message.taskId, "taskId", 120);
      await this.row(taskId, ...args);
      const kind = messageKind(message.kind);
      const author = text(message.author, "author", 120);
      if (typeof message.text !== "string") {
        throw new TaskError("text must be a string");
      }
      const long = kind === "report" || kind === "verdict";
      const stored = long
        ? cutReport(message.text, MAX_REPORT_CHARS)
        : message.text;
      const limit = long ? MAX_REPORT_CHARS : MAX_MESSAGE_CHARS;
      if (stored.length > limit) {
        throw new TaskError(`text must be at most ${limit} characters`);
      }
      const at = Date.now();
      const previous = this.lastMessageAt.get(taskId) ?? 0;
      const createdAt = at > previous ? at : previous + 1;
      this.lastMessageAt.set(taskId, createdAt);
      const row = new TaskMessage({
        id: id ?? randomUUID(),
        taskId,
        kind,
        author,
        text: stored,
        question: message.question,
        facts: message.facts,
        createdAt,
      });
      const created = await this.messages().create(row, ...args);
      return this.messageView(created);
    });
  }

  /**
   * @description Rewrites the `question` of one row, only while it has no answer.
   * @param {string} messageId - row of the thread.
   * @param {object} answer - what was answered and by whom.
   * @param {string} answer.answer - the answer.
   * @param {string} answer.answeredBy - who answered.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskMessageView>} the answered row.
   * @throws {TaskNotFoundError} when the row is unknown.
   * @throws {TaskTransitionError} (409) when the question was already answered.
   */
  async closeQuestion(
    messageId: string,
    answer: { answer: string; answeredBy: string },
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView> {
    return this.enqueue(async () => {
      const id = text(messageId, "messageId", 120);
      const reply = text(answer?.answer, "answer", 20000);
      const answeredBy = text(answer?.answeredBy, "answeredBy", 120);
      const current = await this.findMessage(id, ...args);
      if (!current) {
        throw new TaskNotFoundError(`Task message "${id}" was not found`);
      }
      if (!current.question) {
        throw new TaskError(`Task message "${id}" is not a question`);
      }
      if (current.question.answer !== undefined) {
        throw new TaskTransitionError(
          `Task message "${id}" was already answered`
        );
      }
      const next = new TaskMessage({
        ...current,
        question: { ...current.question, answer: reply, answeredBy },
      });
      const updated = await this.messages().update(next, ...args);
      return this.messageView(updated);
    });
  }

  /**
   * @description Changes the `to` of one question row while it has no answer
   * @summary Used when a question addressed to an agent must go to who gave the work,
   * or to the person once the agent it was addressed to saw it and did not answer.
   * @param {string} messageId - row of the thread.
   * @param {string} to - `person` or the agent profile id it goes to now.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskMessageView>} the updated row.
   * @throws {TaskNotFoundError} when the row is unknown.
   * @throws {TaskError} when the row is not a question.
   * @throws {TaskTransitionError} (409) when the question was already answered.
   */
  async redirectQuestion(
    messageId: string,
    to: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView> {
    return this.enqueue(async () => {
      const id = text(messageId, "messageId", 120);
      const target = text(to, "to", 120);
      const current = await this.findMessage(id, ...args);
      if (!current) {
        throw new TaskNotFoundError(`Task message "${id}" was not found`);
      }
      if (!current.question) {
        throw new TaskError(`Task message "${id}" is not a question`);
      }
      if (current.question.answer !== undefined) {
        throw new TaskTransitionError(
          `Task message "${id}" was already answered`
        );
      }
      const next = new TaskMessage({
        ...current,
        question: { ...current.question, to: target },
      });
      const updated = await this.messages().update(next, ...args);
      return this.messageView(updated);
    });
  }

  /**
   * @description Read one page of the thread of a task
   * @summary The newest `limit` rows (50 when absent, 1 to 200), older than
   * the row `before`, answered from the oldest to the newest. `more` says
   * whether older rows are left before the page.
   * @param {string} taskId - task id.
   * @param {{ before?: string; limit?: number }} [page] - the row to read before and how many rows.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ rows: TaskMessageView[]; more: boolean }>} the page and whether older rows exist.
   * @throws {TaskNotFoundError} when the task is unknown.
   * @throws {TaskError} (400) for a `limit` out of the range, or a `before` that is not a row of this task.
   */
  async thread(
    taskId: string,
    page: { before?: string; limit?: number } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ rows: TaskMessageView[]; more: boolean }> {
    const limit =
      page?.limit === undefined || page?.limit === null ? 50 : page.limit;
    if (
      typeof limit !== "number" ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 200
    ) {
      throw new TaskError("limit must be between 1 and 200");
    }
    const all = await this.wholeThread(taskId, ...args);
    let older = all;
    if (page?.before !== undefined && page?.before !== null && page.before !== "") {
      const index = all.findIndex((row) => row.id === page.before);
      if (index < 0) {
        throw new TaskError(`Task message "${page.before}" is not of task "${taskId}"`);
      }
      older = all.slice(0, index);
    }
    const rows = older.slice(-limit);
    return { rows, more: older.length > rows.length };
  }

  /**
   * @description Read the whole thread of one task, oldest first.
   * @summary Ordered by `createdAt` and then `id`.
   * @param {string} taskId - task id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskMessageView[]>} every row of the thread.
   * @throws {TaskNotFoundError} when the task is unknown.
   */
  async wholeThread(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView[]> {
    const key = optionalText(taskId, "taskId", 120);
    if (!key) throw new TaskNotFoundError("A task id is required");
    await this.row(key, ...args);
    const rows = (await this.messages()
      .select()
      .where(Condition.attr<TaskMessage>("taskId").eq(key))
      .execute(...args)) as TaskMessage[];
    return rows
      .sort((left, right) =>
        left.createdAt !== right.createdAt
          ? left.createdAt - right.createdAt
          : left.id < right.id
            ? -1
            : left.id > right.id
              ? 1
              : 0
      )
      .map((row) => this.messageView(row));
  }

  /**
   * @description How many reports each of the given tasks has in its thread
   * @summary Reads the thread rows once for all the tasks and counts the rows
   * of kind `report` of each; a task with none answers 0. The stored `attempts`
   * of a task is not this count: it goes back to 0.
   * @param {readonly string[]} taskIds - the tasks to count.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<Map<string, number>>} one count for each task asked.
   */
  async countReports(
    taskIds: readonly string[],
    ...args: MaybeContextualArg<any>
  ): Promise<Map<string, number>> {
    const ids = new Set(
      (taskIds ?? []).filter(
        (id): id is string => typeof id === "string" && id.length > 0
      )
    );
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(id, 0);
    if (!ids.size) return counts;
    const rows = (await this.messages()
      .select()
      .execute(...args)) as TaskMessage[];
    for (const row of rows) {
      if (row.kind === "report" && ids.has(row.taskId)) {
        counts.set(row.taskId, (counts.get(row.taskId) ?? 0) + 1);
      }
    }
    return counts;
  }

  /**
   * @description Read the rows `report` of the given tasks
   * @summary One reading by the ids of the tasks, never the whole table, ordered by
   * when each row was stored.
   * @param {readonly string[]} taskIds - the tasks whose reports are read.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskMessageView[]>} the report rows of those tasks.
   */
  async reportsOf(
    taskIds: readonly string[],
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessageView[]> {
    const ids = [
      ...new Set(
        (taskIds ?? []).filter(
          (id): id is string => typeof id === "string" && id.length > 0
        )
      ),
    ];
    if (!ids.length) return [];
    const rows = (await this.messages()
      .select()
      .where(
        Condition.attr<TaskMessage>("taskId").in(ids).and(
          Condition.attr<TaskMessage>("kind").eq("report")
        )
      )
      .execute(...args)) as TaskMessage[];
    return rows
      .sort((left, right) =>
        left.createdAt !== right.createdAt
          ? left.createdAt - right.createdAt
          : left.id < right.id
            ? -1
            : left.id > right.id
              ? 1
              : 0
      )
      .map((row) => this.messageView(row));
  }

  private async findMessage(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskMessage | undefined> {
    try {
      return await this.messages().read(id, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw error instanceof HarnessError ? error : new TaskError(error);
    }
  }

  /**
   * @description Decompose a task into child tasks.
   * @summary Creates one child per item with `parentId` set and links the
   * `decomposes` graph edge. Duplicate titles are rejected.
   * @param {string} id - parent task id.
   * @param {DecomposeRequest} request - child specifications.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView[]>} the created children.
   */
  async decompose(
    id: string,
    request: DecomposeRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    return this.enqueue(() => this.decomposeRow(id, request, ...args));
  }

  private async decomposeRow(
    id: string,
    request: DecomposeRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    const parent = await this.row(id, ...args);
    if (!request || !Array.isArray(request.items) || !request.items.length) {
      throw new TaskError("decompose requires a non-empty items array");
    }
    const seen = new Set<string>();
    const created: TaskView[] = [];
    for (const item of request.items) {
      const title = text(item?.title, "items[].title", 240);
      if (seen.has(title.toLowerCase())) {
        throw new TaskError(`duplicate child title "${title}"`);
      }
      seen.add(title.toLowerCase());
      created.push(
        await this.createRow(
          {
            title,
            description: item.description,
            priority: item.priority,
            assignee: item.assignee,
            projectId: parent.projectId,
            workspaceId: parent.workspaceId,
            parentId: parent.id,
            source: parent.source,
          },
          ...args
        )
      );
    }
    return created;
  }

  /**
   * @description Replace the dependencies of one task.
   * @summary Validates that every dependency exists, rejects self edges, and
   * refuses a set that would introduce a directed cycle.
   * @param {string} id - the depending task.
   * @param {string[]} dependsOnTaskIds - tasks this task must wait for.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView[]>} the persisted dependency targets, projected as tasks.
   * @throws {TaskCycleError} when the proposed edges form a cycle.
   */
  async setDependencies(
    id: string,
    dependsOnTaskIds: string[],
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    return this.enqueue(async () => {
      await this.row(id, ...args);
      const requested = [...new Set((dependsOnTaskIds ?? []).map(String))];
      for (const target of requested) {
        if (target === id) {
          throw new TaskCycleError(`Task "${id}" cannot depend on itself`);
        }
        await this.row(target, ...args);
      }
      const allDeps = (await this.dependencies()
        .select()
        .execute(...args)) as TaskDependency[];
      const others = allDeps.filter((row) => row.taskId !== id);
      const nodes = [
        ...new Set([
          ...((await this.tasks().select().execute(...args)) as Task[]).map(
            (row) => row.id
          ),
          ...requested,
        ]),
      ];
      const proposed = [
        ...others.map((row) => ({
          from: row.taskId,
          to: row.dependsOnTaskId,
        })),
        ...requested.map((target) => ({ from: id, to: target })),
      ];
      const report = findCycle(nodes, proposed);
      if (report.hasCycle) {
        throw new TaskCycleError(
          `Dependencies for "${id}" would create a cycle: ${report.cycle.join(
            " -> "
          )}`
        );
      }
      const current = allDeps.filter((row) => row.taskId === id);
      for (const row of current) {
        await this.dependencies().delete(row.id, ...args);
      }
      const created: TaskView[] = [];
      for (const target of requested) {
        await this.dependencies().create(
          new TaskDependency({
            id: dependencyId(id, target),
            taskId: id,
            dependsOnTaskId: target,
            createdAt: Date.now(),
          }),
          ...args
        );
        created.push(this.view(await this.row(target, ...args)));
      }
      this.notify();
      return created;
    });
  }

  /**
   * @description Read the tasks one task depends on.
   * @param {string} id - task id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskView[]>} dependency targets.
   */
  async dependenciesOf(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    await this.row(id, ...args);
    const rows = ((await this.dependencies()
      .select()
      .execute(...args)) as TaskDependency[]).filter(
      (row) => row.taskId === id
    );
    const tasks = (await this.tasks().select().execute(...args)) as Task[];
    const byId = new Map(tasks.map((task) => [task.id, task]));
    return rows
      .map((row) => byId.get(row.dependsOnTaskId))
      .filter((row): row is Task => Boolean(row))
      .map((row) => this.view(row));
  }

  /**
   * @description Project the task graph, optionally scoped to a project, workspace, conversation or subtree
   * @summary The scope is a project, a workspace, the tasks of a conversation with everything below them
   * (`sessionId`, as `list`), or one task and everything below it (`rootId`, which wins over the others).
   * Every node carries what it waits for and whether it is ready, read over every task, also the ones the
   * scope leaves out. The view carries the longest chain of needs of the tasks that did not end.
   * @param {object} [filter] - optional scope.
   * @param {string} [filter.projectId] - restrict the graph to one project.
   * @param {string} [filter.workspaceId] - restrict the graph to one workspace.
   * @param {string} [filter.sessionId] - restrict the graph to the main tasks of one conversation and all tasks below them.
   * @param {string} [filter.rootId] - restrict the graph to that task and all tasks below it; wins over the others.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskGraphView>} nodes, edges, a topological order and the critical path.
   */
  async graph(
    filter: {
      projectId?: string;
      workspaceId?: string;
      sessionId?: string;
      rootId?: string;
    } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TaskGraphView> {
    const all = ((await this.tasks().select().execute(...args)) as Task[]).filter(
      (row) => !OFF_BOARD_KINDS.includes(row.kind ?? "work")
    );
    const allDeps = (await this.dependencies()
      .select()
      .execute(...args)) as TaskDependency[];
    const byId = new Map(all.map((row) => [row.id, row]));
    const selected = this.graphScope(all, filter);
    const ids = new Set(selected.map((row) => row.id));
    const deps = allDeps.filter(
      (row) => ids.has(row.taskId) && ids.has(row.dependsOnTaskId)
    );
    const edges: TaskGraphEdge[] = [];
    for (const task of selected) {
      if (task.parentId && ids.has(task.parentId)) {
        edges.push({
          id: `decomposes:${task.parentId}->${task.id}`,
          from: task.parentId,
          to: task.id,
          kind: "decomposes" as TaskEdgeKind,
        });
      }
    }
    for (const dep of deps) {
      edges.push({
        id: dependencyId(dep.taskId, dep.dependsOnTaskId),
        from: dep.taskId,
        to: dep.dependsOnTaskId,
        kind: "depends" as TaskEdgeKind,
      });
    }
    const openTitles = new Map<string, string[]>();
    for (const dependency of allDeps) {
      const need = byId.get(dependency.dependsOnTaskId);
      if (!need || need.status === "done") continue;
      const titles = openTitles.get(dependency.taskId) ?? [];
      if (!titles.includes(need.title)) titles.push(need.title);
      openTitles.set(dependency.taskId, titles);
    }
    const nodes = selected.map((task) => {
      const openNeeds = openTitles.get(task.id) ?? [];
      return {
        id: task.id,
        title: task.title,
        status: task.status,
        parentId: task.parentId,
        priority: task.priority,
        assignee: task.assignee,
        agentProfileId: task.agentProfileId,
        sessionId: task.sessionId,
        waiting: task.waiting,
        ready:
          task.status === "todo" &&
          Boolean(task.agentProfileId || task.workflowId) &&
          !task.holder &&
          openNeeds.length === 0,
        openNeeds,
        ...(task.estimateMinutes !== undefined &&
        task.estimateMinutes !== null
          ? { estimate: task.estimateMinutes }
          : {}),
      };
    });
    return {
      nodes,
      edges,
      order: topologicalOrder(
        nodes.map((node) => node.id),
        edges.map((edge) => ({ from: edge.from, to: edge.to }))
      ),
      critical: criticalPath(
        selected.map((row) => ({
          id: row.id,
          status: row.status,
          createdAt: row.createdAt,
        })),
        edges
      ),
    };
  }

  /** The tasks the scope of {@link TaskService.graph} keeps, in the order of the store. */
  private graphScope(
    all: readonly Task[],
    filter: {
      projectId?: string;
      workspaceId?: string;
      sessionId?: string;
      rootId?: string;
    }
  ): Task[] {
    if (filter.rootId) {
      const root = all.find((row) => row.id === filter.rootId);
      if (!root) return [];
      const below = new Set(
        descendantsOf(all, root.id).map((row) => row.id)
      );
      below.add(root.id);
      return all.filter((row) => below.has(row.id));
    }
    let scoped: Set<string> | null = null;
    if (filter.sessionId) {
      scoped = new Set(
        all
          .filter(
            (row) => !row.parentId && row.sessionId === filter.sessionId
          )
          .map((row) => row.id)
      );
      let grew = true;
      while (grew) {
        grew = false;
        for (const row of all) {
          if (!scoped.has(row.id) && row.parentId && scoped.has(row.parentId)) {
            scoped.add(row.id);
            grew = true;
          }
        }
      }
    }
    return all.filter((row) => {
      if (filter.projectId && row.projectId !== filter.projectId) return false;
      if (filter.workspaceId && row.workspaceId !== filter.workspaceId)
        return false;
      if (scoped && !scoped.has(row.id)) return false;
      return true;
    });
  }

  /**
   * @description Validate a proposed dependency edge set for cycles.
   * @param {Array} edges - proposed directed edges, each shaped `{ from, to }`.
   * @returns {Promise<CycleReport>} cycle report.
   */
  async validateEdges(
    edges: Array<{ from: string; to: string }>
  ): Promise<CycleReport> {
    const nodes = [
      ...new Set(edges.flatMap((edge) => [String(edge.from), String(edge.to)])),
    ];
    return findCycle(
      nodes,
      edges.map((edge) => ({ from: String(edge.from), to: String(edge.to) }))
    );
  }

  private async row(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<Task> {
    const key = optionalText(id, "taskId", 120);
    if (!key) throw new TaskNotFoundError("A task id is required");
    try {
      return await this.tasks().read(key, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new TaskNotFoundError(`Task "${key}" was not found`);
      }
      throw error instanceof HarnessError ? error : new TaskError(error);
    }
  }

  /**
   * @description How the checks and reviews of a card stand, read from its thread
   * @summary `checks` counts the last `check` row of each name written since
   * `startedAt`; when it is absent the stored checks are kept. A row passes
   * when its result is `pass`. `reviews` counts the `approve` and `changes`
   * verdicts of the last round with rows written since `startedAt` (every row
   * when it is absent). When neither has a count the standing is absent.
   * @param {Task} current - the stored task.
   * @param {number | undefined} startedAt - when the work in progress began, when known.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskStanding | undefined>} the standing, or `undefined`.
   */
  private async standingOf(
    current: Task,
    startedAt: number | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskStanding | undefined> {
    const thread = await this.wholeThread(current.id, ...args);
    let checks: TaskStanding["checks"];
    if (startedAt !== undefined) {
      const last = new Map<string, string>();
      for (const row of thread) {
        if (row.kind !== "check" || row.createdAt < startedAt) continue;
        const name = row.facts?.name;
        const result = row.facts?.result;
        if (typeof name !== "string" || typeof result !== "string") continue;
        last.set(name, result);
      }
      if (last.size) {
        checks = {
          passed: [...last.values()].filter((result) => result === "pass")
            .length,
          total: last.size,
        };
      }
    } else {
      checks = current.standing?.checks;
    }
    let reviews: TaskStanding["reviews"];
    const verdicts = thread.filter(
      (row) =>
        row.kind === "verdict" &&
        (startedAt === undefined || row.createdAt >= startedAt)
    );
    if (verdicts.length) {
      const rounds = verdicts.map((row) => Number(row.facts?.round ?? 0));
      const lastRound = Math.max(...rounds);
      const rows = verdicts.filter((_, index) => rounds[index] === lastRound);
      const approved = rows.filter(
        (row) => row.facts?.verdict === "approve"
      ).length;
      const changes = rows.filter(
        (row) => row.facts?.verdict === "changes"
      ).length;
      if (approved + changes > 0) reviews = { approved, changes };
    }
    if (!checks && !reviews) return undefined;
    return {
      ...(checks ? { checks } : {}),
      ...(reviews ? { reviews } : {}),
    };
  }

  private view(
    row: Task,
    openNeeds?: number,
    options: {
      finished?: boolean;
      subtasks?: { done: number; total: number };
    } = {}
  ): TaskView {
    const hasSummary = row.finished !== undefined && row.finished !== null;
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      projectId: row.projectId,
      workspaceId: row.workspaceId,
      parentId: row.parentId,
      assignee: row.assignee,
      ...(openNeeds !== undefined ? { openNeeds } : {}),
      agentProfileId: row.agentProfileId ?? undefined,
      workflowId: row.workflowId ?? undefined,
      ...(row.madeBy !== undefined && row.madeBy !== null
        ? { madeBy: row.madeBy }
        : {}),
      sessionId: row.sessionId ?? undefined,
      runId: row.runId ?? undefined,
      source: row.source,
      externalId: row.externalId,
      ...(row.externalStatus !== undefined && row.externalStatus !== null
        ? { externalStatus: row.externalStatus }
        : {}),
      externalUrl: row.externalUrl,
      branch: row.branch,
      ...(row.columnId !== undefined && row.columnId !== null
        ? { columnId: row.columnId }
        : {}),
      labels: row.labels ?? [],
      ...(row.startedAt !== undefined && row.startedAt !== null
        ? { startedAt: row.startedAt }
        : {}),
      ...(row.workedMs !== undefined && row.workedMs !== null
        ? { workedMs: row.workedMs }
        : {}),
      ...(row.standing !== undefined && row.standing !== null
        ? { standing: row.standing }
        : {}),
      ...(row.comments !== undefined && row.comments !== null
        ? { comments: row.comments }
        : {}),
      ...(row.archivedAt !== undefined && row.archivedAt !== null
        ? { archivedAt: row.archivedAt }
        : {}),
      ...(options.subtasks ? { subtasks: options.subtasks } : {}),
      order: row.order,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      kind: row.kind ?? "work",
      revision: row.revision ?? 0,
      acceptance: row.acceptance ?? [],
      ...(row.writeScopes !== undefined && row.writeScopes !== null
        ? { writeScopes: row.writeScopes }
        : {}),
      ...(row.waiting !== undefined && row.waiting !== null
        ? { waiting: row.waiting }
        : {}),
      ...(row.holder !== undefined && row.holder !== null
        ? { holder: row.holder }
        : {}),
      ...(row.requesterSessionId !== undefined &&
      row.requesterSessionId !== null
        ? { requesterSessionId: row.requesterSessionId }
        : {}),
      ...(row.teamId !== undefined && row.teamId !== null
        ? { teamId: row.teamId }
        : {}),
      ...(row.notice !== undefined && row.notice !== null
        ? { notice: row.notice }
        : {}),
      ...(row.notesToldAt !== undefined && row.notesToldAt !== null
        ? { notesToldAt: row.notesToldAt }
        : {}),
      ...(row.stoppedBy !== undefined && row.stoppedBy !== null
        ? { stoppedBy: row.stoppedBy }
        : {}),
      ...(row.answerOnly !== undefined && row.answerOnly !== null
        ? { answerOnly: row.answerOnly }
        : {}),
      ...(row.endedBy !== undefined && row.endedBy !== null
        ? { endedBy: row.endedBy }
        : {}),
      ...(row.quiet !== undefined && row.quiet !== null
        ? { quiet: row.quiet }
        : {}),
      ...(row.chain !== undefined && row.chain !== null
        ? { chain: row.chain }
        : {}),
      ...(row.chainDepth !== undefined && row.chainDepth !== null
        ? { chainDepth: row.chainDepth }
        : {}),
      ...(row.doneAt !== undefined && row.doneAt !== null
        ? { doneAt: row.doneAt }
        : {}),
      ...(row.fromDevice !== undefined && row.fromDevice !== null
        ? { fromDevice: row.fromDevice }
        : {}),
      ...(row.worktrees !== undefined && row.worktrees !== null
        ? { worktrees: row.worktrees }
        : {}),
      ...(row.afterMerge !== undefined && row.afterMerge !== null
        ? { afterMerge: row.afterMerge }
        : {}),
      ...(row.folderKept !== undefined && row.folderKept !== null
        ? { folderKept: row.folderKept }
        : {}),
      ...(row.worktree !== undefined && row.worktree !== null
        ? { worktree: row.worktree }
        : {}),
      ...(row.pullRequest !== undefined && row.pullRequest !== null
        ? { pullRequest: row.pullRequest }
        : {}),
      ...(hasSummary ? { hasSummary: true } : {}),
      ...(hasSummary && options.finished !== false
        ? { finished: row.finished }
        : {}),
      ...(row.attempts !== undefined && row.attempts !== null
        ? { attempts: row.attempts }
        : {}),
      ...(row.rounds !== undefined && row.rounds !== null
        ? { rounds: row.rounds }
        : {}),
      ...(row.budgetUsd !== undefined && row.budgetUsd !== null
        ? { budgetUsd: row.budgetUsd }
        : {}),
      ...(row.budgetTokens !== undefined && row.budgetTokens !== null
        ? { budgetTokens: row.budgetTokens }
        : {}),
      ...(row.estimateMinutes !== undefined && row.estimateMinutes !== null
        ? { estimateMinutes: row.estimateMinutes }
        : {}),
    };
  }
}

// The `@service` decorator replaces the class with an injectable wrapper that
// keeps the prototype but drops static members; expose `over` on the wrapper.
const taskServiceOriginal = (
  TaskService as unknown as { __original?: typeof TaskService }
).__original;
if (taskServiceOriginal?.over !== undefined) {
  Object.defineProperty(TaskService, "over", {
    value: taskServiceOriginal.over,
    writable: true,
    configurable: true,
  });
}

/**
 * @description Statuses that make up the active board.
 * @summary Exposed for the board UI; kept aligned with
 * {@link ACTIVE_TASK_STATUSES}.
 * @const BOARD_ACTIVE_STATUSES
 */
export const BOARD_ACTIVE_STATUSES = ACTIVE_TASK_STATUSES;
