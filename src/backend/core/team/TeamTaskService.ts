import "reflect-metadata";
import { rehydrateAdapterDates } from "../persistence/dateHydration";
import {
  Adapter,
  Condition,
  ModelService,
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import { Model } from "@decaf-ts/decorator-validation";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { EventBus } from "../events/EventBus";
import { asHarnessError } from "../../../shared/errors";
import { TeamError } from "./errors";
import {
  fromSnapshot,
  snapshotRecord,
  taskStorageKey,
  TeamTask,
  TeamTaskEvent,
  toSnapshot,
  TEAM_TASK_CREATED_EVENT,
  TEAM_TASK_UPDATED_EVENT,
} from "./models";
import {
  assertTaskGraphCandidate,
  TeamTaskGraphError,
  type TeamTaskGraphViolation,
} from "./task-graph";
import type {
  CreateTeamTaskRequest,
  TeamTaskAction,
  TeamTaskChange,
  TeamTaskSnapshot,
  TeamTaskStatus,
  TeamTaskView,
  UpdateTeamTaskRequest,
  WaitForChangeOptions,
} from "./types";
import {
  dependenciesOf,
  optionalText,
  requiredId,
  requiredText,
  taskIdOf,
  teamIdOf,
  writeScopesOf,
} from "./validation";

export const TEAM_TASK_CHANGE_CHANNEL = "team/task/change";

export type TeamTaskAdapterKind = "fs" | "ram";

export interface TeamTaskServiceConfig {
  adapter?: TeamTaskAdapterKind;
  root?: string;
  alias?: string;
  watch?: boolean;
  maxTasks?: number;
  waitTimeoutMs?: number;
}

export const DEFAULT_TEAM_TASK_CONFIG: Required<TeamTaskServiceConfig> = {
  adapter: "fs",
  root: "./harness/.harness/data",
  alias: "harness-team",
  watch: false,
  maxTasks: 256,
  waitTimeoutMs: 30_000,
};

const TASK_GRAPH_ERROR_CODES: Record<TeamTaskGraphViolation, any> = {
  missing: "TEAM_TASK_NOT_FOUND",
  duplicate: "TEAM_INVALID_ARGUMENT",
  cycle: "TEAM_TASK_DEPENDENCY_CYCLE",
};

class AdapterBoundModelService<
  M extends Model<boolean>
> extends ModelService<M> {
  constructor(clazz: Constructor<M>, repository: Repo<M>) {
    super(clazz);
    this._repository = repository;
  }
}

interface Waiter {
  afterRevision: number;
  resolve: (view: TeamTaskView) => void;
  reject: (error: unknown) => void;
  timer?: ReturnType<typeof setTimeout>;
  signal?: AbortSignal;
  onAbort?: () => void;
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function numericTaskNumber(id: string): number | undefined {
  const match = /^task-(\d+)$/u.exec(id);
  if (match === null) return undefined;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) ? value : undefined;
}

function scopesOverlap(left: string, right: string): boolean {
  return (
    left === right ||
    left.startsWith(`${right}/`) ||
    right.startsWith(`${left}/`)
  );
}

@service("harness-team")
export class TeamTaskService extends Service {
  @service("harness-event-bus")
  protected bus!: EventBus;

  private config: TeamTaskServiceConfig = {};
  private adapter?: Adapter<any, any, any, any>;
  /** Whether the caller named an adapter kind; an existing alias keeps its own flavour otherwise. */
  private adapterRequested = false;
  private ownsAdapter = false;
  private tasks?: ModelService<TeamTask>;
  private events?: ModelService<TeamTaskEvent>;
  private initializing?: Promise<void>;
  private maxTasksRef = DEFAULT_TEAM_TASK_CONFIG.maxTasks;
  private waitTimeoutRef = DEFAULT_TEAM_TASK_CONFIG.waitTimeoutMs;
  private readonly queues = new Map<string, Promise<void>>();
  private readonly waiters = new Map<string, Set<Waiter>>();
  private readonly latest = new Map<string, TeamTaskView>();

  constructor() {
    super();
  }

  async initialize(
    config: TeamTaskServiceConfig = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "initialize", true)).for(
      this.initialize
    );
    this.config = { ...this.config, ...config };
    this.adapterRequested = config.adapter !== undefined;
    if (config.maxTasks !== undefined) {
      if (!Number.isSafeInteger(config.maxTasks) || config.maxTasks < 1) {
        throw new TeamError(
          "maxTasks must be a positive safe integer",
          "TEAM_INVALID_ARGUMENT"
        );
      }
      this.maxTasksRef = config.maxTasks;
    }
    if (config.waitTimeoutMs !== undefined) {
      if (!isNonNegativeInteger(config.waitTimeoutMs)) {
        throw new TeamError(
          "waitTimeoutMs must be a non-negative safe integer",
          "TEAM_INVALID_ARGUMENT"
        );
      }
      this.waitTimeoutRef = config.waitTimeoutMs;
    }
    this.releasePersistence();
    log.info("Initializing harness team task service", {
      adapter: this.config.adapter ?? DEFAULT_TEAM_TASK_CONFIG.adapter,
      alias: this.config.alias ?? DEFAULT_TEAM_TASK_CONFIG.alias,
    });
    await this.ensureReady();
  }

  get adapterAlias(): string | undefined {
    return this.adapter?.alias;
  }

  get maxTasks(): number {
    return this.maxTasksRef;
  }

  async createTask(
    request: CreateTeamTaskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamTaskView> {
    const { log } = (await this.logCtx(args, "createTask", true)).for(
      this.createTask
    );
    const teamId = teamIdOf(request?.teamId);
    const subject = requiredText(request?.subject, "subject", 200);
    const description = requiredText(
      request?.description,
      "description",
      16_384
    );
    const requestedId =
      request?.id === undefined ? undefined : requiredId(request.id, "task id");
    const ownerId = optionalText(request?.ownerId, "ownerId", 256);
    const ownerName = optionalText(request?.ownerName, "ownerName", 256);
    const writeScopes = writeScopesOf(request?.writeScopes);
    await this.ensureReady();

    return this.enqueue(teamId, async () => {
      const tasks = await this.loadTasks(teamId, ...args);
      const active = tasks.filter((task) => task.status !== "deleted").length;
      if (active >= this.maxTasksRef) {
        throw new TeamError(
          `Team task limit ${this.maxTasksRef} reached`,
          "TEAM_TASK_LIMIT"
        );
      }
      const id = requestedId ?? `task-${this.nextTaskNumber(tasks)}`;
      if (tasks.some((task) => task.id === id)) {
        throw new TeamError(
          `team task "${id}" already exists`,
          "TEAM_INVALID_ARGUMENT"
        );
      }
      const blockedBy = this.dependencies(request?.blockedBy, tasks);
      const now = Date.now();
      const snapshot: TeamTaskSnapshot = {
        id,
        teamId,
        revision: 1,
        subject,
        description,
        status: "pending",
        blockedBy,
        writeScopes,
        createdAt: now,
        updatedAt: now,
      };
      if (ownerId !== undefined) snapshot.ownerId = ownerId;
      if (ownerName !== undefined) snapshot.ownerName = ownerName;
      this.assertTaskGraph(tasks, snapshot);
      const created = await this.persistCreate(snapshot, ...args);
      const view = this.projectView(tasks, created);
      await this.recordChange(
        created,
        TEAM_TASK_CREATED_EVENT,
        undefined,
        ...args
      );
      log.info(`Created team task "${created.id}"`, { teamId });
      return view;
    });
  }

  async getTask(
    teamId: string,
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamTaskView> {
    const team = teamIdOf(teamId);
    const id = taskIdOf(taskId);
    await this.ensureReady();
    const tasks = await this.loadTasks(team, ...args);
    const task = tasks.find((candidate) => candidate.id === id);
    if (task === undefined || task.teamId !== team) {
      throw new TeamError(
        `team task "${id}" not found`,
        "TEAM_TASK_NOT_FOUND"
      );
    }
    return this.projectView(tasks, task);
  }

  async listTasks(
    teamId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamTaskView[]> {
    const team = teamIdOf(teamId);
    await this.ensureReady();
    const tasks = await this.loadTasks(team, ...args);
    return this.sortTasks(tasks)
      .filter((task) => task.status !== "deleted")
      .map((task) => this.projectView(tasks, task));
  }

  async updateTask(
    request: UpdateTeamTaskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamTaskView> {
    const { log } = (await this.logCtx(args, "updateTask", true)).for(
      this.updateTask
    );
    const teamId = teamIdOf(request?.teamId);
    const taskId = taskIdOf(request?.taskId);
    const actorId = requiredText(request?.actorId, "actorId", 256);
    if (!isNonNegativeInteger(request?.expectedRevision)) {
      throw new TeamError(
        "expectedRevision must be a non-negative safe integer",
        "TEAM_INVALID_ARGUMENT"
      );
    }
    const action: TeamTaskAction = request?.action;
    await this.ensureReady();

    return this.enqueue(teamId, async () => {
      const tasks = await this.loadTasks(teamId, ...args);
      const current = tasks.find((task) => task.id === taskId);
      if (current === undefined || current.teamId !== teamId) {
        throw new TeamError(
          `team task "${taskId}" not found`,
          "TEAM_TASK_NOT_FOUND"
        );
      }
      if (current.revision !== request.expectedRevision) {
        throw new TeamError(
          `stale team task "${current.id}" revision ${request.expectedRevision}; current revision is ${current.revision}`,
          "TEAM_TASK_STALE_REVISION"
        );
      }
      if (current.status === "deleted") {
        throw new TeamError(
          `team task "${current.id}" is deleted`,
          "TEAM_TASK_DELETED"
        );
      }
      const next = this.applyAction(tasks, current, action, actorId, request);
      next.revision = current.revision + 1;
      next.updatedAt = Date.now();
      this.assertTaskGraph(tasks, next);
      const persisted = await this.persistUpdate(next, ...args);
      const view = this.projectView(tasks, persisted);
      await this.recordChange(
        persisted,
        TEAM_TASK_UPDATED_EVENT,
        current.revision,
        ...args
      );
      log.info(`Updated team task "${persisted.id}"`, {
        teamId,
        action,
        revision: persisted.revision,
      });
      return view;
    });
  }

  async waitForChange(
    taskId: string,
    options: WaitForChangeOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TeamTaskView> {
    const id = taskIdOf(taskId);
    const teamId =
      options.teamId === undefined ? undefined : teamIdOf(options.teamId);
    await this.ensureReady();
    const current = await this.requireTask(id, teamId, ...args);
    const key = taskStorageKey(current.teamId, id);
    const after = options.afterRevision ?? current.revision;
    if (current.revision > after) return current;
    return new Promise<TeamTaskView>((resolve, reject) => {
      const waiter: Waiter = {
        afterRevision: after,
        resolve,
        reject,
      };
      const timeoutMs =
        options.timeoutMs === undefined
          ? this.waitTimeoutRef
          : options.timeoutMs;
      if (timeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          this.removeWaiter(key, waiter);
          reject(
            new TeamError(
              `timed out waiting for team task "${id}" to change after revision ${after}`,
              "TEAM_WAIT_TIMEOUT"
            )
          );
        }, timeoutMs);
      }
      if (options.signal) {
        waiter.signal = options.signal;
        const onAbort = () => {
          this.removeWaiter(key, waiter);
          reject(
            new TeamError(
              `wait for team task "${id}" was aborted`,
              "TEAM_WAIT_ABORTED"
            )
          );
        };
        waiter.onAbort = onAbort;
        if (options.signal.aborted) {
          onAbort();
          return;
        }
        options.signal.addEventListener("abort", onAbort, { once: true });
      }
      this.addWaiter(key, waiter);
      const cached = this.latest.get(key);
      if (cached !== undefined && cached.revision > after) {
        this.removeWaiter(key, waiter);
        resolve(cached);
      }
    });
  }

  async waitForTaskCompleted(
    taskId: string,
    options: WaitForChangeOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TeamTaskView> {
    const id = taskIdOf(taskId);
    const teamId =
      options.teamId === undefined ? undefined : teamIdOf(options.teamId);
    while (true) {
      const current = await this.requireTask(id, teamId, ...args);
      if (current.status === "completed") return current;
      if (current.status === "deleted") {
        throw new TeamError(
          `team task "${id}" was deleted before it completed`,
          "TEAM_TASK_DELETED"
        );
      }
      await this.waitForChange(
        id,
        { ...options, afterRevision: current.revision },
        ...args
      );
    }
  }

  dispose(...args: MaybeContextualArg<any>): void {
    for (const [, set] of this.waiters) {
      for (const waiter of [...set]) {
        this.removeWaiterEntry(set, waiter);
        waiter.reject(
          new TeamError(
            "team task service was disposed while waiting for a change",
            "TEAM_WAIT_ABORTED"
          )
        );
      }
    }
    this.waiters.clear();
    this.latest.clear();
    this.releasePersistence();
    void args;
  }

  private applyAction(
    tasks: TeamTaskSnapshot[],
    current: TeamTaskSnapshot,
    action: TeamTaskAction,
    actorId: string,
    request: UpdateTeamTaskRequest
  ): TeamTaskSnapshot {
    const lead = request.isLead === true;
    const owner = current.ownerId === actorId;
    const authorizeOwner = (): void => {
      if (!lead && !owner) {
        throw new TeamError(
          "task mutation requires its owner or Team Lead",
          "TEAM_TASK_UNAUTHORIZED"
        );
      }
    };
    switch (action) {
      case "claim": {
        if (current.ownerId !== undefined && current.ownerId !== actorId) {
          throw new TeamError(
            `team task "${current.id}" is owned by another member`,
            "TEAM_TASK_ALREADY_CLAIMED"
          );
        }
        if (current.status !== "pending") {
          throw new TeamError(
            `team task "${current.id}" is ${current.status}; claim requires pending`,
            "TEAM_TASK_BLOCKED"
          );
        }
        if (!this.ready(tasks, current)) {
          throw new TeamError(
            `team task "${current.id}" has unfinished dependencies; complete them before claiming`,
            "TEAM_TASK_BLOCKED"
          );
        }
        const next = this.withOwner({
          ...current,
          status: "in_progress",
          ownerId: actorId,
        });
        const name = optionalText(request.ownerName, "ownerName", 256);
        if (name !== undefined) next.ownerName = name;
        return next;
      }
      case "release":
        authorizeOwner();
        if (current.status !== "in_progress") {
          throw new TeamError(
            "only an in-progress task can be released",
            "TEAM_TASK_INVALID_TRANSITION"
          );
        }
        return this.withoutOwner({ ...current, status: "pending" });
      case "edit":
        authorizeOwner();
        if (
          request.subject === undefined &&
          request.description === undefined &&
          request.writeScopes === undefined
        ) {
          throw new TeamError(
            "task edit requires subject, description, or writeScopes",
            "TEAM_INVALID_ARGUMENT"
          );
        }
        return {
          ...current,
          ...(request.subject === undefined
            ? {}
            : { subject: requiredText(request.subject, "subject", 200) }),
          ...(request.description === undefined
            ? {}
            : {
                description: requiredText(
                  request.description,
                  "description",
                  16_384
                ),
              }),
          ...(request.writeScopes === undefined
            ? {}
            : { writeScopes: writeScopesOf(request.writeScopes) }),
        };
      case "set_dependencies": {
        authorizeOwner();
        if (request.blockedBy === undefined) {
          throw new TeamError(
            "set_dependencies requires blockedBy",
            "TEAM_INVALID_ARGUMENT"
          );
        }
        return {
          ...current,
          blockedBy: this.dependencies(request.blockedBy, tasks, current.id),
        };
      }
      case "complete":
        authorizeOwner();
        if (current.status !== "in_progress") {
          throw new TeamError(
            "only an in-progress task can complete",
            "TEAM_TASK_INVALID_TRANSITION"
          );
        }
        return { ...current, status: "completed" };
      case "reopen":
        authorizeOwner();
        if (current.status !== "completed") {
          throw new TeamError(
            "only a completed task can reopen",
            "TEAM_TASK_INVALID_TRANSITION"
          );
        }
        return this.withoutOwner({ ...current, status: "pending" });
      case "reassign": {
        if (!lead) {
          throw new TeamError(
            "only the Team Lead can reassign tasks",
            "TEAM_LEAD_REQUIRED"
          );
        }
        if (
          current.status !== "pending" &&
          current.status !== "in_progress"
        ) {
          throw new TeamError(
            "only a pending or in-progress task can be reassigned",
            "TEAM_TASK_INVALID_TRANSITION"
          );
        }
        const ownerId = optionalText(request.ownerId, "ownerId", 256);
        if (ownerId === undefined) {
          return this.withoutOwner({ ...current, status: "pending" });
        }
        if (!this.ready(tasks, current)) {
          throw new TeamError(
            `team task "${current.id}" is blocked`,
            "TEAM_TASK_BLOCKED"
          );
        }
        return this.withOwner({
          ...current,
          status: "in_progress",
          ownerId,
          ...(request.ownerName === undefined
            ? {}
            : { ownerName: requiredText(request.ownerName, "ownerName", 256) }),
        });
      }
      case "delete": {
        authorizeOwner();
        const dependent = tasks.find(
          (task) =>
            task.status !== "deleted" &&
            task.id !== current.id &&
            task.blockedBy.includes(current.id)
        );
        if (dependent !== undefined) {
          throw new TeamError(
            `team task "${current.id}" still blocks "${dependent.id}"`,
            "TEAM_TASK_HAS_DEPENDENTS"
          );
        }
        return { ...current, status: "deleted" };
      }
      default:
        throw new TeamError(
          `unsupported task action ${String(action)}`,
          "TEAM_INVALID_ARGUMENT"
        );
    }
  }

  private withOwner(task: TeamTaskSnapshot): TeamTaskSnapshot {
    return { ...task };
  }

  private withoutOwner(task: TeamTaskSnapshot): TeamTaskSnapshot {
    const without: TeamTaskSnapshot = { ...task };
    delete without.ownerId;
    delete without.ownerName;
    return without;
  }

  private ready(
    tasks: readonly TeamTaskSnapshot[],
    task: TeamTaskSnapshot
  ): boolean {
    return task.blockedBy.every(
      (id) => tasks.find((candidate) => candidate.id === id)?.status === "completed"
    );
  }

  private projectView(
    tasks: readonly TeamTaskSnapshot[],
    task: TeamTaskSnapshot
  ): TeamTaskView {
    const warnings = new Set<string>();
    if (task.status === "pending" || task.status === "in_progress") {
      for (const other of tasks) {
        if (other.id === task.id || other.status !== "in_progress") continue;
        if (
          task.writeScopes.some((left) =>
            other.writeScopes.some((right) => scopesOverlap(left, right))
          )
        ) {
          warnings.add(`write scopes overlap with ${other.id}`);
        }
      }
    }
    const view: TeamTaskView = {
      id: task.id,
      teamId: task.teamId,
      revision: task.revision,
      subject: task.subject,
      description: task.description,
      status: task.status,
      blockedBy: [...task.blockedBy],
      writeScopes: [...task.writeScopes],
      ready: task.status === "pending" && this.ready(tasks, task),
      writeScopeWarnings: [...warnings],
    };
    if (task.ownerId !== undefined) view.ownerId = task.ownerId;
    if (task.ownerName !== undefined) view.ownerName = task.ownerName;
    return view;
  }

  private dependencies(
    values: readonly string[] | undefined,
    tasks: readonly TeamTaskSnapshot[],
    self?: string
  ): string[] {
    const ids = dependenciesOf(values, self);
    for (const id of ids) {
      const task = tasks.find((candidate) => candidate.id === id);
      if (task === undefined || task.status === "deleted") {
        throw new TeamError(
          `blocker task "${id}" not found`,
          "TEAM_TASK_NOT_FOUND"
        );
      }
    }
    return ids;
  }

  private assertTaskGraph(
    tasks: readonly TeamTaskSnapshot[],
    candidate: TeamTaskSnapshot
  ): void {
    try {
      assertTaskGraphCandidate(tasks, candidate);
    } catch (error: unknown) {
      if (!(error instanceof TeamTaskGraphError)) throw error;
      throw new TeamError(error.message, TASK_GRAPH_ERROR_CODES[error.violation]);
    }
  }

  private nextTaskNumber(tasks: readonly { id: string }[]): number {
    let next = 1;
    for (const task of tasks) {
      const numeric = numericTaskNumber(task.id);
      if (numeric !== undefined) next = Math.max(next, numeric + 1);
    }
    return next;
  }

  private sortTasks(tasks: readonly TeamTaskSnapshot[]): TeamTaskSnapshot[] {
    const numeric = (id: string) => numericTaskNumber(id);
    return [...tasks].sort((left, right) => {
      const leftNumeric = numeric(left.id);
      const rightNumeric = numeric(right.id);
      if (leftNumeric !== undefined && rightNumeric !== undefined) {
        return leftNumeric - rightNumeric;
      }
      if (leftNumeric !== undefined) return -1;
      if (rightNumeric !== undefined) return 1;
      if (left.createdAt !== right.createdAt) {
        return left.createdAt - right.createdAt;
      }
      return left.id.localeCompare(right.id);
    });
  }

  private async requireTask(
    taskId: string,
    teamId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamTaskView> {
    await this.ensureReady();
    if (teamId !== undefined) {
      let task: TeamTask | undefined;
      try {
        for (const key of [taskStorageKey(teamId, taskId), taskId]) {
          try {
            task = await this.tasks!.read(key, ...args);
            break;
          } catch (error: unknown) {
            if (!(error instanceof NotFoundError)) throw error;
          }
        }
      } catch (error: unknown) {
        throw asHarnessError(error, `Failed to read team task "${taskId}"`);
      }
      if (task === undefined) {
        throw new TeamError(
          `team task "${taskId}" not found`,
          "TEAM_TASK_NOT_FOUND"
        );
      }
      const snapshot = toSnapshot(task);
      const tasks = await this.loadTasks(snapshot.teamId, ...args);
      return this.projectView(tasks, snapshot);
    }
    const rows = (await this.tasks!.select().execute(...args)) as TeamTask[];
    const matches = rows
      .map((row) => toSnapshot(row))
      .filter((snapshot) => snapshot.id === taskId);
    if (matches.length === 0) {
      throw new TeamError(
        `team task "${taskId}" not found`,
        "TEAM_TASK_NOT_FOUND"
      );
    }
    if (matches.length > 1) {
      throw new TeamError(
        `team task "${taskId}" exists in more than one team; pass the team id`,
        "TEAM_INVALID_ARGUMENT"
      );
    }
    const snapshot = matches[0];
    const tasks = await this.loadTasks(snapshot.teamId, ...args);
    return this.projectView(tasks, snapshot);
  }

  private async loadTasks(
    teamId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamTaskSnapshot[]> {
    await this.ensureReady();
    const rows = (await this.tasks!
      .select()
      .where(Condition.attr<TeamTask>("teamId").eq(teamId))
      .execute(...args)) as TeamTask[];
    return rows.map((row) => toSnapshot(row));
  }

  private async persistCreate(
    snapshot: TeamTaskSnapshot,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamTaskSnapshot> {
    try {
      const created = await this.tasks!.create(
        fromSnapshot(snapshot),
        ...args
      );
      return toSnapshot(created);
    } catch (error: unknown) {
      throw asHarnessError(
        error,
        `Failed to create team task "${snapshot.id}"`,
        "TeamCreateError"
      );
    }
  }

  private async persistUpdate(
    snapshot: TeamTaskSnapshot,
    ...args: MaybeContextualArg<any>
  ): Promise<TeamTaskSnapshot> {
    try {
      const storageKey = await this.existingStorageKey(snapshot, ...args);
      const updated = await this.tasks!.update(
        fromSnapshot(snapshot, storageKey),
        ...args
      );
      return toSnapshot(updated);
    } catch (error: unknown) {
      throw asHarnessError(
        error,
        `Failed to update team task "${snapshot.id}"`,
        "TeamUpdateError"
      );
    }
  }

  /**
   * @description Finds the key a task row was persisted with
   * @summary New rows use the team-scoped key; rows written before team
   * scoping keep their raw task id, so updates try the composite key and then
   * the raw id.
   * @param {TeamTaskSnapshot} snapshot - task snapshot with its team-local id.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<string>} the storage key to update the row under.
   */
  private async existingStorageKey(
    snapshot: TeamTaskSnapshot,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const composite = taskStorageKey(snapshot.teamId, snapshot.id);
    for (const candidate of [composite, snapshot.id]) {
      try {
        await this.tasks!.read(candidate, ...args);
        return candidate;
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
    return composite;
  }

  private async recordChange(
    task: TeamTaskSnapshot,
    type: string,
    previousRevision: number | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const event = new TeamTaskEvent({
      id: `${taskStorageKey(task.teamId, task.id)}+${task.revision}`,
      teamId: task.teamId,
      taskId: task.id,
      revision: task.revision,
      type,
      task: snapshotRecord(task),
      ts: Date.now(),
    });
    try {
      await this.events!.create(event, ...args);
    } catch (error: unknown) {
      throw asHarnessError(
        error,
        `Failed to record change for team task "${task.id}"`,
        "TeamEventError"
      );
    }
    const tasks = await this.loadTasks(task.teamId, ...args);
    const change: TeamTaskChange = {
      task: this.projectView(tasks, task),
      ...(previousRevision === undefined ? {} : { previousRevision }),
    };
    const key = taskStorageKey(task.teamId, task.id);
    this.latest.set(key, change.task);
    this.resolveWaiters(key, change.task);
    await this.bus.dispatch(TEAM_TASK_CHANGE_CHANNEL, change, ...args);
  }

  private addWaiter(key: string, waiter: Waiter): void {
    let set = this.waiters.get(key);
    if (set === undefined) {
      set = new Set<Waiter>();
      this.waiters.set(key, set);
    }
    set.add(waiter);
  }

  private removeWaiter(key: string, waiter: Waiter): void {
    const set = this.waiters.get(key);
    if (set !== undefined) this.removeWaiterEntry(set, waiter);
  }

  private removeWaiterEntry(set: Set<Waiter>, waiter: Waiter): void {
    set.delete(waiter);
    if (waiter.timer !== undefined) clearTimeout(waiter.timer);
    if (waiter.signal && waiter.onAbort) {
      waiter.signal.removeEventListener("abort", waiter.onAbort);
    }
  }

  private resolveWaiters(key: string, view: TeamTaskView): void {
    const set = this.waiters.get(key);
    if (set === undefined) return;
    for (const waiter of [...set]) {
      if (view.revision <= waiter.afterRevision) continue;
      this.removeWaiterEntry(set, waiter);
      waiter.resolve(view);
    }
  }

  private enqueue<T>(teamId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(teamId) ?? Promise.resolve();
    const result = previous.then(task, task);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.queues.set(teamId, tail);
    void tail.finally(() => {
      if (this.queues.get(teamId) === tail) this.queues.delete(teamId);
    });
    return result;
  }

  private ensureReady(): Promise<void> {
    if (this.tasks && this.events) return Promise.resolve();
    if (!this.initializing) {
      this.initializing = this.buildPersistence().catch((error) => {
        this.initializing = undefined;
        throw error;
      });
    }
    return this.initializing;
  }

  private async buildPersistence(): Promise<void> {
    const config = { ...DEFAULT_TEAM_TASK_CONFIG, ...this.config };
    if (config.adapter !== "fs" && config.adapter !== "ram") {
      throw new TeamError(
        `Unsupported team task adapter "${config.adapter}"; expected "fs" or "ram"`,
        "TEAM_INVALID_ARGUMENT"
      );
    }

    let adapter: Adapter<any, any, any, any> | undefined;
    try {
      adapter = Adapter.get(config.alias) as
        | Adapter<any, any, any, any>
        | undefined;
    } catch {
      adapter = undefined;
    }
    if (
      adapter &&
      this.adapterRequested &&
      adapter.flavour !== config.adapter
    ) {
      throw new TeamError(
        `Adapter alias "${config.alias}" is already bound to flavour "${adapter.flavour}", not "${config.adapter}"`,
        "TEAM_INVALID_ARGUMENT"
      );
    }
    if (!adapter) {
      adapter = await this.createAdapter(config);
      this.ownsAdapter = true;
    }
    await adapter.initialize();
    if (adapter.flavour === "fs") rehydrateAdapterDates(adapter);
    this.adapter = adapter;

    const taskRepository = Repository.forModel<TeamTask, Repo<TeamTask>>(
      TeamTask,
      adapter.alias
    );
    const eventRepository = Repository.forModel<TeamTaskEvent, Repo<TeamTaskEvent>>(
      TeamTaskEvent,
      adapter.alias
    );
    this.tasks = new AdapterBoundModelService(TeamTask, taskRepository);
    this.events = new AdapterBoundModelService(TeamTaskEvent, eventRepository);
  }

  private async createAdapter(
    config: Required<TeamTaskServiceConfig>
  ): Promise<Adapter<any, any, any, any>> {
    if (config.adapter === "ram") {
      const { RamAdapter } = await import("@decaf-ts/core/ram");
      const adapter = new RamAdapter({ user: "harness" }, config.alias);
      await adapter.initialize();
      return adapter;
    }
    const { HarnessFilesystemAdapter } = await import(
      "../persistence/HarnessFilesystemAdapter"
    );
    const adapter = new HarnessFilesystemAdapter(
      {
        user: "harness",
        rootDir: config.root,
        watch: config.watch,
      },
      config.alias
    );
    await adapter.initialize();
    return adapter;
  }

  private releasePersistence(): void {
    if (this.adapter && this.ownsAdapter) {
      Adapter.unregister(this.adapter.alias);
    }
    this.adapter = undefined;
    this.ownsAdapter = false;
    this.tasks = undefined;
    this.events = undefined;
    this.initializing = undefined;
    this.queues.clear();
  }
}

export function teamTaskService(): TeamTaskService {
  return Service.get<TeamTaskService>("harness-team");
}

export type { TeamTaskStatus };
