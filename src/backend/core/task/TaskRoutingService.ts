import "reflect-metadata";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import {
  TaskRouteReferenceError,
  TaskRoutingError,
} from "./errors";
import type {
  RouteTaskRequest,
  SetTaskRouteRequest,
  TaskRouteTarget,
  TaskRouteView,
  TaskView,
} from "./types";
import type { TaskFlowService } from "./TaskFlowService";
import type { WorkflowRunCause } from "../workflow/types";
import { taskContext } from "./context";

const MAX_PROMPT_CHARS = 20_000;
const MAX_VARIABLES_CHARS = 8_000;

/**
 * @description Minimal task store the routing service needs
 * @summary Implemented by {@link TaskService}; `setRoute` is the only write
 * path so route fields stay validated and separate from the generic patch.
 * @interface TaskRoutingTaskStore
 * @category Tasks
 */
export interface TaskRoutingTaskStore {
  get(id: string, ...args: MaybeContextualArg<any>): Promise<TaskView>;
  setRoute(
    id: string,
    patch: SetTaskRouteRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView>;
}

/**
 * @description Minimal agent-profile reader
 * @interface TaskRoutingAgentProfiles
 * @category Tasks
 */
export interface TaskRoutingAgentProfiles {
  runtimeOf(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ agentId: string; name?: string }>;
}

/**
 * @description Minimal agentic-run starter/reader
 * @interface TaskRoutingAgenticRuns
 * @category Tasks
 */
export interface TaskRoutingAgenticRuns {
  start(
    request: {
      rootAgentId: string;
      prompt: string;
      label?: string;
      wait?: boolean;
      /** Project whose scope selects the run's LLM credential. */
      projectId?: string;
      /** Explicit workspace override for LLM credential resolution. */
      workspaceId?: string;
      /** Tenant id for LLM credential resolution; defaults to the single org. */
      organizationId?: string;
      /** Human check of the person who starts the run. */
      approve?: () => Promise<unknown>;
    },
    ...args: MaybeContextualArg<any>
  ): Promise<{ runId: string; status: string; rootSessionId: string }>;
  get?(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ runId: string; status: string }>;
  /** Waits for a run to end and answers its final view. */
  waitForRun?(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ runId: string; status: string }>;
}

/**
 * @description Minimal workflow reader/runner
 * @interface TaskRoutingWorkflows
 * @category Tasks
 */
export interface TaskRoutingWorkflows {
  get(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ id: string; name?: string; publishedRevision?: number }>;
  run(
    id: string,
    request: {
      input?: string;
      variables?: Record<string, unknown>;
      provider?: string;
      model?: string;
      agentProfileId?: string;
      wait?: boolean;
      revision?: number | "published";
    },
    overrides: { approve?: () => Promise<unknown>; cause?: WorkflowRunCause },
    ...args: MaybeContextualArg<any>
  ): Promise<{ id: string; status: string; workflowId: string }>;
  /**
   * Asks the human check of the wide agents of the workflow, when it has one.
   * Used to ask before a route cancels the run of the task.
   */
  checkApproval?(
    id: string,
    approve: () => Promise<unknown>,
    revision?: number | "published",
    ...args: MaybeContextualArg<any>
  ): Promise<void>;
  getRun?(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ id: string; status: string }>;
  /** Waits for a run to end and answers its final view. */
  waitForRun?(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ id: string; status: string }>;
}

/**
 * @description Minimal session creator/reader
 * @interface TaskRoutingSessions
 * @category Tasks
 */
export interface TaskRoutingSessions {
  create(
    input: { title?: string; model?: string },
    ...args: MaybeContextualArg<any>
  ): Promise<{ sessionId: string; title?: string }>;
  get?(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ sessionId: string }>;
}

/**
 * @description Minimal durable session log appender
 * @interface TaskRoutingSessionLog
 * @category Tasks
 */
export interface TaskRoutingSessionLog {
  append(
    sessionId: string,
    type: string,
    payload: Record<string, any>,
    ...args: MaybeContextualArg<any>
  ): Promise<unknown>;
}

/**
 * @description Collaborators used by {@link TaskRoutingService}
 * @summary Every dependency is an interface so the routing logic can be tested
 * with doubles and so a missing service fails with one clear routing error
 * instead of a missing-injectable crash.
 * @interface TaskRoutingDependencies
 * @category Tasks
 */
export interface TaskRoutingDependencies {
  tasks: TaskRoutingTaskStore;
  profiles?: TaskRoutingAgentProfiles;
  agentic?: TaskRoutingAgenticRuns;
  workflows?: TaskRoutingWorkflows;
  sessions?: TaskRoutingSessions;
  sessionLog?: TaskRoutingSessionLog;
  /** Task flow that changes who has a task, when wired. */
  flow?: Pick<TaskFlowService, "assign" | "startWorkflow">;
}

function requiredText(
  value: unknown,
  field: string,
  max: number
): string {
  if (typeof value !== "string" || !value.trim().length) {
    throw new TaskRoutingError(`${field} must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw new TaskRoutingError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function optionalText(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new TaskRoutingError(`${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw new TaskRoutingError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function bound(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}\u2026`;
}

/** Asks the human check once for a route, even when the check and the start both use it. */
function once(
  approve: (() => Promise<unknown>) | undefined
): (() => Promise<unknown>) | undefined {
  if (!approve) return undefined;
  let called: Promise<unknown> | undefined;
  return () => (called ??= approve());
}

function boundedVariables(
  value: unknown
): Record<string, unknown> | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new TaskRoutingError("variables must be a plain object");
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TaskRoutingError("variables must be a plain object");
  }
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new TaskRoutingError("variables must be JSON-serializable");
  }
  if (serialized.length > MAX_VARIABLES_CHARS) {
    throw new TaskRoutingError(
      `variables must serialize to at most ${MAX_VARIABLES_CHARS} characters`
    );
  }
  return value as Record<string, unknown>;
}

function target(value: unknown): TaskRouteTarget {
  if (value === "agent" || value === "workflow" || value === "chat") {
    return value;
  }
  throw new TaskRoutingError(
    `target must be one of agent, workflow, chat; received "${String(value)}"`
  );
}

function requireDependency<T>(
  value: T | undefined,
  name: string
): T {
  if (!value) {
    throw new HarnessError(
      `Task routing requires the ${name} service`,
      "TaskRoutingUnavailableError",
      503
    );
  }
  return value;
}

/**
 * @description Routes board tasks to an agent, a workflow, or a conversation.
 * @summary Owns the "assign this task" backend. An `agent` route starts an
 * agentic run for a stored agent profile, a `workflow` route starts a workflow
 * run, and a `chat` route creates (or links) a durable session seeded with the
 * task context. An agent route forwards the task's `projectId` as the run's
 * credential scope, so the run resolves its LLM credential against the task's
 * project → workspace → organization chain. Every route is idempotent:
 * repeating the same target returns the existing link unless `force` is set.
 * References are validated before the task is written. With a
 * {@link TaskFlowService} wired, `setRoute` is called only by the flow:
 * {@link TaskFlowService.assign} writes the new route and stops what the task
 * had in the queue of the task; {@link unroute} is the same step with no
 * target. `wait: true` also goes through it: the flow starts and stores the run
 * without waiting, and the routing waits for its end outside the queue of the
 * task before it answers.
 * @class TaskRoutingService
 * @category Tasks
 * @example
 * ```typescript
 * const routing = new TaskRoutingService({ tasks, profiles, agentic });
 * await routing.route(taskId, { target: "agent", agentProfileId: "reviewer" });
 * ```
 */
export class TaskRoutingService {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: TaskRoutingDependencies) {}

  /**
   * @description Run one agent route at a time for a task.
   * @summary A second call waits for the first, then reads the task again.
   * @param {string} taskId - the task being routed.
   * @param {function(): Promise<T>} run - the route step.
   * @returns {Promise<T>} the result of the step.
   * @private
   */
  private serializeTask<T>(
    taskId: string,
    run: () => Promise<T>
  ): Promise<T> {
    const previous = this.inFlight.get(taskId) ?? Promise.resolve();
    const result = previous.then(run, run);
    const tail = result.then(
      () => undefined,
      () => undefined
    );
    this.inFlight.set(taskId, tail);
    void tail.finally(() => {
      if (this.inFlight.get(taskId) === tail) this.inFlight.delete(taskId);
    });
    return result;
  }

  /**
   * @description Route a task to an agent, workflow, or chat.
   * @summary An `agent` target starts an agentic run with the task's
   * `projectId` carried as its credential scope; the workflow and chat targets
   * are unaffected by the task's scope.
   * @param {string} taskId - the task to route.
   * @param {RouteTaskRequest} request - the route target and options.
   * @param {...MaybeContextualArg<any>} args - decaf request context.
   * @returns {Promise<TaskRouteView>} the persisted link and started run/session.
   */
  async route(
    taskId: string,
    request: RouteTaskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskRouteView> {
    const task = await this.deps.tasks.get(
      requiredText(taskId, "taskId", 120),
      ...args
    );
    const requested = target(request?.target);
    if (requested === "agent") return this.routeToAgent(task, request ?? {}, ...args);
    if (requested === "workflow") {
      return this.routeToWorkflow(task, request ?? {}, ...args);
    }
    return this.routeToChat(task, request ?? {}, ...args);
  }

  /**
   * @description Read the current route of a task.
   * @param {string} taskId - the task to read.
   * @param {...MaybeContextualArg<any>} args - decaf request context.
   * @returns {Promise<object>} the current link as
   * `{ task, target, runStatus? }`.
   */
  async current(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{
    task: TaskView;
    target: TaskRouteTarget | null;
    runStatus?: string;
  }> {
    const task = await this.deps.tasks.get(
      requiredText(taskId, "taskId", 120),
      ...args
    );
    const routeTarget = this.targetOf(task);
    const runStatus = await this.runStatus(routeTarget, task, ...args);
    return { task, target: routeTarget, ...(runStatus ? { runStatus } : {}) };
  }

  /**
   * @description Clear every routing link on a task.
   * @summary With a flow wired the whole change runs in the queue of the task through
   * {@link TaskFlowService.assign}: its active run is cancelled, the task is freed and goes
   * back to `todo`, and the links are cleared in one write. Without a flow the links are
   * cleared here and the run is left alone.
   * @param {string} taskId - the task to unroute.
   * @param {...MaybeContextualArg<any>} args - decaf request context.
   * @returns {Promise<TaskView>} the updated task.
   */
  async unroute(
    taskId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskView> {
    const id = requiredText(taskId, "taskId", 120);
    if (this.deps.flow) {
      return this.deps.flow.assign(id, null, { by: "person" }, ...args);
    }
    return this.deps.tasks.setRoute(
      id,
      {
        agentProfileId: null,
        workflowId: null,
        sessionId: null,
        runId: null,
      },
      ...args
    );
  }

  /**
   * @description Start (or link) the task's agentic run.
   * @summary Validates the profile and, with a flow wired, hands the route
   * to {@link TaskFlowService.assign}, which writes the route and starts the run in the
   * queue of the task after every check passed. Without a flow it seeds the run prompt from
   * the task context and starts the run with `task.projectId` when it is set so the run's
   * root and delegated turns resolve the project-scoped LLM credential.
   * An unchanged existing route returns the current link unless `force` is set.
   * @param {TaskView} task - the task being routed.
   * @param {RouteTaskRequest} request - the agent route options.
   * @param {...MaybeContextualArg<any>} args - decaf request context.
   * @returns {Promise<TaskRouteView>} the persisted link and run status.
   * @throws {TaskRouteReferenceError} when the agent profile is missing.
   * @private
   */
  private async routeToAgent(
    task: TaskView,
    request: RouteTaskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskRouteView> {
    return this.serializeTask(task.id, async () => {
      const current = await this.deps.tasks.get(task.id, ...args);
      const agentProfileId = requiredText(
        request.agentProfileId,
        "agentProfileId",
        120
      );
      const profiles = requireDependency(this.deps.profiles, "agent profile");
      try {
        await profiles.runtimeOf(agentProfileId, undefined, undefined, ...args);
      } catch (error: unknown) {
        if (error instanceof HarnessError) {
          if (error.code === 404) {
            throw new TaskRouteReferenceError(
              `Agent profile "${agentProfileId}" was not found`
            );
          }
          throw error;
        }
        throw new TaskRouteReferenceError(
          `Agent profile "${agentProfileId}" was not found`
        );
      }
      if (
        !request.force &&
        current.agentProfileId === agentProfileId &&
        current.runId
      ) {
        const runStatus = await this.runStatus("agent", current, ...args);
        return this.view(current, "agent", "linked", {
          agentProfileId,
          runId: current.runId,
          sessionId: current.sessionId,
          runStatus,
        });
      }
      if (this.deps.flow) {
        const updated = await this.deps.flow.assign(
          current.id,
          { kind: "agent", agentProfileId },
          {
            by: "person",
            ...(request.approve ? { approve: request.approve } : {}),
          },
          ...args
        );
        let result = updated;
        const agentic = this.deps.agentic;
        if (request.wait === true && updated.runId && agentic?.waitForRun) {
          await agentic.waitForRun(updated.runId, ...args);
          result = await this.deps.tasks.get(current.id, ...args);
        }
        const runStatus = await this.runStatus("agent", result, ...args);
        return this.view(result, "agent", "routed", {
          agentProfileId: result.agentProfileId,
          runId: result.runId,
          sessionId: result.sessionId,
          runStatus,
        });
      }
      const prompt = bound(
        optionalText(request.prompt, "prompt", MAX_PROMPT_CHARS) ??
          taskContext(current),
        MAX_PROMPT_CHARS
      );
      const agentic = requireDependency(this.deps.agentic, "agentic run");
      const run = await agentic.start(
        {
          rootAgentId: agentProfileId,
          prompt,
          label: current.title,
          ...(current.projectId ? { projectId: current.projectId } : {}),
          ...(request.wait === true ? { wait: true } : {}),
          ...(request.approve ? { approve: request.approve } : {}),
        },
        ...args
      );
      const updated = await this.deps.tasks.setRoute(
        current.id,
        {
          agentProfileId,
          workflowId: null,
          runId: run.runId,
          sessionId: run.rootSessionId,
        },
        ...args
      );
      return this.view(updated, "agent", "routed", {
        agentProfileId,
        runId: run.runId,
        sessionId: run.rootSessionId,
        runStatus: run.status,
      });
    });
  }

  private async routeToWorkflow(
    task: TaskView,
    request: RouteTaskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskRouteView> {
    return this.serializeTask(task.id, async () => {
      const current = await this.deps.tasks.get(task.id, ...args);
      const workflowId = requiredText(request.workflowId, "workflowId", 120);
      const workflows = requireDependency(this.deps.workflows, "workflow");
      let workflow: { id: string; name?: string; publishedRevision?: number };
      try {
        workflow = await workflows.get(workflowId, ...args);
      } catch (error: unknown) {
        if (error instanceof HarnessError) {
          if (error.code === 404) {
            throw new TaskRouteReferenceError(
              `Workflow "${workflowId}" was not found`
            );
          }
          throw error;
        }
        throw new TaskRouteReferenceError(
          `Workflow "${workflowId}" was not found`
        );
      }
      const revision =
        workflow.publishedRevision !== undefined ? "published" : undefined;
      const workflowAgentProfileId = optionalText(
        request.agentProfileId,
        "agentProfileId",
        120
      );
      if (workflowAgentProfileId) {
        const profiles = requireDependency(this.deps.profiles, "agent profile");
        try {
          await profiles.runtimeOf(
            workflowAgentProfileId,
            undefined,
            undefined,
            ...args
          );
        } catch (error: unknown) {
          if (error instanceof HarnessError) {
            if (error.code === 404) {
              throw new TaskRouteReferenceError(
                `Agent profile "${workflowAgentProfileId}" was not found`
              );
            }
            throw error;
          }
          throw new TaskRouteReferenceError(
            `Agent profile "${workflowAgentProfileId}" was not found`
          );
        }
      }
      const variables = boundedVariables(request.variables);
      if (!request.force && current.workflowId === workflowId && current.runId) {
        const runStatus = await this.runStatus("workflow", current, ...args);
        return this.view(current, "workflow", "linked", {
          workflowId,
          runId: current.runId,
          sessionId: current.sessionId,
          runStatus,
        });
      }
      const startRun = async (
        fresh: TaskView,
        approve: (() => Promise<unknown>) | undefined = request.approve,
        wait: boolean | undefined = request.wait
      ) =>
        workflows.run(
          workflowId,
          {
            input: bound(
              optionalText(request.input, "input", MAX_PROMPT_CHARS) ??
                taskContext(fresh),
              MAX_PROMPT_CHARS
            ),
            variables: {
              taskId: fresh.id,
              ...(variables ?? {}),
            },
            ...(optionalText(request.provider, "provider", 120)
              ? { provider: request.provider as string }
              : {}),
            ...(optionalText(request.model, "model", 200)
              ? { model: request.model as string }
              : {}),
            ...(workflowAgentProfileId
              ? { agentProfileId: workflowAgentProfileId }
              : {}),
            ...(revision ? { revision } : {}),
            ...(wait !== undefined ? { wait } : {}),
          },
          {
            ...(approve ? { approve } : {}),
            cause: { kind: "task", text: fresh.title },
          },
          ...args
        );
      if (this.deps.flow) {
        const runApprove = once(request.approve);
        const checkApproval = workflows.checkApproval;
        if (request.wait !== true) {
          const input = optionalText(request.input, "input", MAX_PROMPT_CHARS);
          const provider = optionalText(request.provider, "provider", 120);
          const model = optionalText(request.model, "model", 200);
          if (checkApproval && runApprove) {
            await checkApproval.call(
              workflows,
              workflowId,
              runApprove,
              revision,
              ...args
            );
          }
          const fresh = await this.deps.tasks.get(current.id, ...args);
          const updated = await this.deps.flow.startWorkflow(
            fresh.id,
            {
              by: "person",
              force: true,
              workflowId,
              ...(input ? { input } : {}),
              ...(variables ? { variables } : {}),
              ...(provider ? { provider } : {}),
              ...(model ? { model } : {}),
              ...(workflowAgentProfileId
                ? { agentProfileId: workflowAgentProfileId }
                : {}),
              ...(runApprove ? { approve: runApprove } : {}),
            },
            ...args
          );
          return this.view(updated, "workflow", "routed", {
            workflowId: updated.workflowId,
            runId: updated.runId,
            runStatus: "running",
          });
        }
        const updated = await this.deps.flow.assign(
          current.id,
          {
            kind: "workflow",
            workflowId,
            ...(checkApproval
              ? {
                  check: async () => {
                    if (!runApprove) return;
                    await checkApproval.call(
                      workflows,
                      workflowId,
                      runApprove,
                      revision,
                      ...args
                    );
                  },
                }
              : {}),
            start: async (fresh) => ({
              runId: (await startRun(fresh, runApprove, false)).id,
            }),
          },
          {
            by: "person",
            ...(request.approve ? { approve: request.approve } : {}),
          },
          ...args
        );
        let result = updated;
        if (updated.runId && workflows.waitForRun) {
          await workflows.waitForRun(updated.runId, ...args);
          result = await this.deps.tasks.get(current.id, ...args);
        }
        const runStatus = await this.runStatus("workflow", result, ...args);
        return this.view(result, "workflow", "routed", {
          workflowId: result.workflowId,
          runId: result.runId,
          runStatus,
        });
      }
      const run = await startRun(current);
      const updated = await this.deps.tasks.setRoute(
        current.id,
        {
          workflowId,
          agentProfileId: null,
          runId: run.id,
          sessionId: null,
        },
        ...args
      );
      return this.view(updated, "workflow", "routed", {
        workflowId,
        runId: run.id,
        runStatus: run.status,
      });
    });
  }

  private async routeToChat(
    task: TaskView,
    request: RouteTaskRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TaskRouteView> {
    return this.serializeTask(task.id, async () => {
      const current = await this.deps.tasks.get(task.id, ...args);
      const sessions = requireDependency(this.deps.sessions, "session");
      if (!request.force && current.sessionId) {
        const existing = await this.sessionExists(current.sessionId, ...args);
        if (existing) {
          return this.view(current, "chat", "linked", {
            sessionId: current.sessionId,
          });
        }
      }
      const createSession = async (fresh: TaskView) => {
        const title = bound(
          optionalText(request.title, "title", 240) ?? `Task: ${fresh.title}`,
          240
        );
        const model = optionalText(request.model, "model", 200);
        const session = await sessions.create(
          {
            title,
            ...(model ? { model } : {}),
          },
          ...args
        );
        await this.seedTaskContext(session.sessionId, fresh, ...args);
        return session;
      };
      if (this.deps.flow) {
        const updated = await this.deps.flow.assign(
          current.id,
          {
            kind: "chat",
            start: async (fresh) => ({
              sessionId: (await createSession(fresh)).sessionId,
            }),
          },
          { by: "person" },
          ...args
        );
        return this.view(updated, "chat", "routed", {
          sessionId: updated.sessionId,
        });
      }
      const session = await createSession(current);
      const updated = await this.deps.tasks.setRoute(
        current.id,
        {
          agentProfileId: null,
          workflowId: null,
          runId: null,
          sessionId: session.sessionId,
        },
        ...args
      );
      return this.view(updated, "chat", "routed", {
        sessionId: session.sessionId,
      });
    });
  }

  private async seedTaskContext(
    sessionId: string,
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const log = this.deps.sessionLog;
    if (!log) return;
    await log.append(
      sessionId,
      "task/context",
      {
        taskId: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        ...(task.projectId ? { projectId: task.projectId } : {}),
        ...(task.parentId ? { parentId: task.parentId } : {}),
        ...(task.assignee ? { assignee: task.assignee } : {}),
        ...(task.description ? { description: task.description } : {}),
      },
      ...args
    );
  }

  private async sessionExists(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    if (!this.deps.sessions?.get) return true;
    try {
      await this.deps.sessions.get(sessionId, ...args);
      return true;
    } catch {
      return false;
    }
  }

  private targetOf(task: TaskView): TaskRouteTarget | null {
    if (task.agentProfileId) return "agent";
    if (task.workflowId) return "workflow";
    if (task.sessionId) return "chat";
    return null;
  }

  private async runStatus(
    route: TaskRouteTarget | null,
    task: TaskView,
    ...args: MaybeContextualArg<any>
  ): Promise<string | undefined> {
    if (!task.runId) return undefined;
    try {
      if (route === "agent" && this.deps.agentic?.get) {
        return (await this.deps.agentic.get(task.runId, ...args)).status;
      }
      if (route === "workflow" && this.deps.workflows?.getRun) {
        return (await this.deps.workflows.getRun(task.runId, ...args)).status;
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  private view(
    task: TaskView,
    routeTarget: TaskRouteTarget,
    status: "routed" | "linked",
    fields: {
      agentProfileId?: string;
      workflowId?: string;
      runId?: string;
      sessionId?: string;
      runStatus?: string;
    }
  ): TaskRouteView {
    return {
      taskId: task.id,
      target: routeTarget,
      status,
      ...(fields.agentProfileId
        ? { agentProfileId: fields.agentProfileId }
        : {}),
      ...(fields.workflowId ? { workflowId: fields.workflowId } : {}),
      ...(fields.runId ? { runId: fields.runId } : {}),
      ...(fields.sessionId ? { sessionId: fields.sessionId } : {}),
      ...(fields.runStatus ? { runStatus: fields.runStatus } : {}),
      route: task,
    };
  }
}
