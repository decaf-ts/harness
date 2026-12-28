import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError } from "../../../shared/errors";
import {
  TaskCycleError,
  TaskError,
  TaskNotFoundError,
  TaskRouteReferenceError,
  TaskTransitionError,
} from "./errors";
import type { ProjectService } from "../project/ProjectService";
import type { AgentProfileService } from "../studio/AgentProfileService";
import { findCycle, topologicalOrder } from "./graph";
import { dependencyId, Task, TaskDependency } from "./models";
import type {
  BoardColumnView,
  CreateTaskRequest,
  CycleReport,
  DecomposeRequest,
  SetTaskRouteRequest,
  TaskEdgeKind,
  TaskGraphEdge,
  TaskGraphView,
  TaskPriority,
  TaskStatus,
  TaskView,
  UpdateTaskRequest,
} from "./types";
import {
  ACTIVE_TASK_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "./types";

const DEFAULT_PRIORITY: TaskPriority = "medium";

const ALLOWED_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  backlog: ["todo", "cancelled"],
  todo: ["in_progress", "blocked", "cancelled"],
  in_progress: ["in_review", "blocked", "todo", "cancelled"],
  in_review: ["done", "in_progress", "blocked", "cancelled"],
  blocked: ["todo", "in_progress", "cancelled"],
  done: [],
  cancelled: [],
};

const TERMINAL: ReadonlySet<TaskStatus> = new Set(["done", "cancelled"]);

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
  private readonly listeners = new Set<() => void>();

  constructor() {
    super();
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

  /**
   * @description List tasks, optionally filtered.
   * @param {object} [filter] - optional filter.
   * @param {TaskStatus} [filter.status] - restrict to one status.
   * @param {string} [filter.projectId] - restrict to one project.
   * @param {string} [filter.workspaceId] - restrict to one workspace.
   * @param {string} [filter.parentId] - restrict to one parent task.
   * @param {string} [filter.source] - restrict to one task source.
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
    } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView[]> {
    const rows = (await this.tasks()
      .select()
      .execute(...args)) as Task[];
    const dependencies = (await this.dependencies()
      .select()
      .execute(...args)) as TaskDependency[];
    const statusById = new Map(rows.map((row) => [row.id, row.status]));
    const openNeeds = new Map<string, number>();
    for (const dependency of dependencies) {
      const target = statusById.get(dependency.dependsOnTaskId);
      if (target === undefined || target === "done") continue;
      openNeeds.set(
        dependency.taskId,
        (openNeeds.get(dependency.taskId) ?? 0) + 1
      );
    }
    return rows
      .filter((row) => {
        if (filter.status && row.status !== filter.status) return false;
        if (filter.projectId && row.projectId !== filter.projectId) return false;
        if (filter.workspaceId && row.workspaceId !== filter.workspaceId)
          return false;
        if (filter.parentId && row.parentId !== filter.parentId) return false;
        if (filter.source && row.source !== filter.source) return false;
        return true;
      })
      .sort((left, right) => {
        if (left.order !== right.order) return left.order - right.order;
        return left.createdAt - right.createdAt;
      })
      .map((row) => this.view(row, openNeeds.get(row.id) ?? 0));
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
    if (!request || typeof request !== "object") {
      throw new TaskError("A task create request is required");
    }
    if (request.parentId) await this.row(request.parentId, ...args);
    const workspaceId = optionalText(request.workspaceId, "workspaceId", 120);
    let projectId = optionalText(request.projectId, "projectId", 120);
    if (workspaceId) {
      const projects = Service.get<ProjectService>("harness-projects");
      if (!projectId) {
        const matches = await projects.listByWorkspace(workspaceId, ...args);
        if (matches.length === 1) projectId = matches[0].id;
      } else {
        try {
          const project = await projects.get(projectId, ...args);
          if (project.workspaceId && project.workspaceId !== workspaceId) {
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
    }
    const agentProfileId = optionalText(
      request.agentProfileId,
      "agentProfileId",
      120
    );
    if (agentProfileId) {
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
      id: randomUUID(),
      title: text(request.title, "title", 240),
      description: optionalText(request.description, "description", 20000),
      status: status(request.status, "todo"),
      priority: priority(request.priority),
      projectId,
      workspaceId,
      parentId: optionalText(request.parentId, "parentId", 120),
      assignee: optionalText(request.assignee, "assignee", 120),
      agentProfileId,
      source: request.source ?? "local",
      externalId: optionalText(request.externalId, "externalId", 240),
      externalUrl: optionalText(request.externalUrl, "externalUrl", 2000),
      branch: optionalText(request.branch, "branch", 240),
      order,
      createdAt: now,
      updatedAt: now,
    });
    const created = await this.tasks().create(row, ...args);
    this.notify();
    return this.view(created);
  }

  /**
   * @description Patch mutable task fields.
   * @summary Every supplied field replaces the stored value; an omitted field
   * keeps the current value. A supplied `projectId` is normalized and persisted,
   * which lets board intake attribute an existing row to a project.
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
    const current = await this.row(id, ...args);
    if (patch.status && patch.status !== current.status) {
      return this.transition(id, patch.status, ...args);
    }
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
      projectId:
        patch.projectId === undefined
          ? current.projectId
          : optionalText(patch.projectId, "projectId", 120),
      workspaceId:
        patch.workspaceId === undefined
          ? current.workspaceId
          : optionalText(patch.workspaceId, "workspaceId", 120),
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
      updatedAt: Date.now(),
    });
    const updated = await this.tasks().update(next, ...args);
    this.notify();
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
      updatedAt: Date.now(),
    } as any);
    const updated = await this.tasks().update(next, ...args);
    this.notify();
    return this.view(updated);
  }

  /**
   * @description Apply a validated status transition.
   * @summary Enforces {@link ALLOWED_TRANSITIONS}; moving to `done` is refused
   * while a child task is still open.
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
    const current = await this.row(id, ...args);
    const nextStatus = status(target);
    if (nextStatus === current.status) return this.view(current);
    if (!ALLOWED_TRANSITIONS[current.status].includes(nextStatus)) {
      throw new TaskTransitionError(
        `Task "${id}" cannot move from ${current.status} to ${nextStatus}`
      );
    }
    if (nextStatus === "done") {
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
    const next = new Task({
      ...current,
      status: nextStatus,
      updatedAt: Date.now(),
    });
    const updated = await this.tasks().update(next, ...args);
    this.notify();
    return this.view(updated);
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
        await this.create(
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
   * @description Project the task graph, optionally scoped to a project or workspace.
   * @param {object} [filter] - optional project and workspace scope.
   * @param {string} [filter.projectId] - restrict the graph to one project.
   * @param {string} [filter.workspaceId] - restrict the graph to one workspace.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<TaskGraphView>} nodes, edges, and a topological order.
   */
  async graph(
    filter: { projectId?: string; workspaceId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TaskGraphView> {
    const tasks = ((await this.tasks()
      .select()
      .execute(...args)) as Task[]).filter(
      (row) =>
        (!filter.projectId || row.projectId === filter.projectId) &&
        (!filter.workspaceId || row.workspaceId === filter.workspaceId)
    );
    const ids = new Set(tasks.map((row) => row.id));
    const deps = ((await this.dependencies()
      .select()
      .execute(...args)) as TaskDependency[]).filter(
      (row) => ids.has(row.taskId) && ids.has(row.dependsOnTaskId)
    );
    const edges: TaskGraphEdge[] = [];
    for (const task of tasks) {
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
    const nodes = tasks.map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      parentId: task.parentId,
      priority: task.priority,
      assignee: task.assignee,
    }));
    return {
      nodes,
      edges,
      order: topologicalOrder(
        nodes.map((node) => node.id),
        edges.map((edge) => ({ from: edge.from, to: edge.to }))
      ),
    };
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

  /**
   * @description Group tasks into the canonical board columns.
   * @param {object} [filter] - optional project and workspace scope.
   * @param {string} [filter.projectId] - restrict the board to one project.
   * @param {string} [filter.workspaceId] - restrict the board to one workspace.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardColumnView[]>} the board columns.
   */
  async columns(
    filter: { projectId?: string; workspaceId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardColumnView[]> {
    const tasks = await this.list(filter, ...args);
    return BOARD_COLUMNS.map((column) => ({
      ...column,
      tasks: tasks.filter((task) => column.statuses.includes(task.status)),
    }));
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

  private view(row: Task, openNeeds?: number): TaskView {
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
      sessionId: row.sessionId ?? undefined,
      runId: row.runId ?? undefined,
      source: row.source,
      externalId: row.externalId,
      externalUrl: row.externalUrl,
      branch: row.branch,
      order: row.order,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}

/**
 * @description Canonical board columns.
 * @summary Review and Done are surfaced as their own columns so the gate
 * journey is visible on the board.
 * @const BOARD_COLUMNS
 */
export const BOARD_COLUMNS: ReadonlyArray<
  Pick<BoardColumnView, "id" | "title" | "statuses">
> = [
  { id: "backlog", title: "Backlog", statuses: ["backlog"] },
  { id: "todo", title: "To Do", statuses: ["todo"] },
  {
    id: "in_progress",
    title: "In Progress",
    statuses: ["in_progress"],
  },
  { id: "in_review", title: "In Review", statuses: ["in_review"] },
  { id: "blocked", title: "Blocked", statuses: ["blocked"] },
  { id: "done", title: "Done", statuses: ["done"] },
];

/**
 * @description Statuses that make up the active board.
 * @summary Exposed for the board UI; kept aligned with
 * {@link ACTIVE_TASK_STATUSES}.
 * @const BOARD_ACTIVE_STATUSES
 */
export const BOARD_ACTIVE_STATUSES = ACTIVE_TASK_STATUSES;
