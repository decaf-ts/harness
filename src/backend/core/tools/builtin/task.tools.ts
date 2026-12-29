import type { MaybeContextualArg } from "@decaf-ts/core";
import { Service } from "@decaf-ts/core";
import { currentRequestIsLimitedDevice } from "../../context/device-origin";
import type { AgentProfileService } from "../../studio/AgentProfileService";
import type { TaskService } from "../../task/TaskService";
import type {
  TaskFlowService,
  TaskPlanRequest,
} from "../../task/TaskFlowService";
import type { TaskView } from "../../task/types";
import type { SessionLogService } from "../../session/SessionLogService";
import { agentCallNames } from "../../../../shared/agents";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import type { ToolRegistry } from "../ToolRegistry";

export const TASK_PLAN_TOOL_NAME = "task_plan";
export const TASK_LIST_TOOL_NAME = "task_list";
export const TASK_READ_TOOL_NAME = "task_read";
export const TASK_MESSAGE_TOOL_NAME = "task_message";
export const TASK_CANCEL_TOOL_NAME = "task_cancel";

const LIMITED_DEVICE_REFUSAL =
  "A device with limited access cannot divide or change the work of a team.";
const NOT_UNDER_YOU = "This task is not under you.";

/**
 * @description Collaborators of the team task tools
 * @summary The flow and the task store are getters, because the flow is
 * initialized after the base bundle registers the tools.
 * @interface TaskToolDependencies
 * @category Tools
 * @memberOf module:harness/core/tools
 */
export interface TaskToolDependencies {
  flow: () => TaskFlowService;
  tasks: () => TaskService;
  sessions: SessionLogService;
}

const PLAN_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["tasks"],
  properties: {
    main: {
      type: "object",
      additionalProperties: false,
      required: ["title", "description"],
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        acceptance: { type: "array", items: { type: "string" } },
      },
    },
    tasks: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "title", "description", "agent"],
        properties: {
          key: { type: "string" },
          title: { type: "string" },
          description: { type: "string" },
          agent: { type: "string" },
          kind: { type: "string", enum: ["code", "work"] },
          acceptance: { type: "array", items: { type: "string" } },
          needs: { type: "array", items: { type: "string" } },
          writes: { type: "array", items: { type: "string" } },
          priority: {
            type: "string",
            enum: ["low", "medium", "high", "critical"],
          },
        },
      },
    },
  },
};

const LIST_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {},
};

const READ_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["taskId"],
  properties: {
    taskId: { type: "string" },
  },
};

const MESSAGE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["taskId", "text"],
  properties: {
    taskId: { type: "string" },
    text: { type: "string" },
  },
};

const CANCEL_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["taskId", "reason"],
  properties: {
    taskId: { type: "string" },
    reason: { type: "string" },
  },
};

/** JSON value with every member that has no value left out. */
function plainJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => plainJson(item));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>
    )) {
      if (entry === undefined || entry === null) continue;
      out[key] = plainJson(entry);
    }
    return out;
  }
  return value;
}

function ok(answer: unknown): ToolOutput {
  return { content: JSON.stringify(plainJson(answer)) };
}

function refuse(reason: unknown): ToolOutput {
  return {
    content: reason instanceof Error ? reason.message : String(reason),
    isError: true,
  };
}

function authorOf(
  deps: TaskToolDependencies,
  sessionId: string,
  ...args: MaybeContextualArg<any>
): Promise<string> {
  return deps.sessions
    .getSession(sessionId, ...args)
    .then((session) => session?.agentProfileId ?? "program")
    .catch(() => "program");
}

async function callNamesOf(
  ...args: MaybeContextualArg<any>
): Promise<Map<string, string>> {
  try {
    const profiles = Service.get<AgentProfileService>(
      "harness-agent-profiles"
    );
    if (typeof profiles.list !== "function") return new Map();
    return agentCallNames(await profiles.list(...args));
  } catch {
    return new Map();
  }
}

function agentLabel(
  task: TaskView,
  callNames: Map<string, string>
): string | undefined {
  if (!task.agentProfileId) return undefined;
  return callNames.get(task.agentProfileId) ?? task.agentProfileId;
}

function lastNonEmptyLine(text: string): string | undefined {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .reverse()
      .find((line) => line.length > 0) || undefined
  );
}

async function belowTarget(
  deps: TaskToolDependencies,
  context: ToolExecutionContext,
  taskId: string,
  ...args: MaybeContextualArg<any>
): Promise<{ target?: TaskView; below: TaskView[] }> {
  if (typeof taskId !== "string" || !taskId.trim()) return { below: [] };
  const scope = await deps.flow().below(context.sessionId, ...args);
  const target = scope.below.find((task) => task.id === taskId);
  return { target, below: scope.below };
}

function descendantsOf(tasks: readonly TaskView[], rootId: string): TaskView[] {
  const children = new Map<string, TaskView[]>();
  for (const task of tasks) {
    if (!task.parentId) continue;
    const list = children.get(task.parentId) ?? [];
    list.push(task);
    children.set(task.parentId, list);
  }
  const out: TaskView[] = [];
  const seen = new Set<string>([rootId]);
  const queue: string[] = [rootId];
  while (queue.length) {
    const current = queue.shift() as string;
    for (const child of children.get(current) ?? []) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      out.push(child);
      queue.push(child.id);
    }
  }
  return out;
}

/**
 * @description Divide the request of a lead into tasks for the agents under it
 * @class TaskPlanTool
 * @extends Tool
 * @category Tools
 */
export class TaskPlanTool extends Tool {
  readonly name = TASK_PLAN_TOOL_NAME;
  readonly description =
    "Divide the request into tasks for the agents under you. Give each task everything its agent needs: it sees only its own text. The program starts the tasks, in the order of their needs. After this call end your turn: you are woken when they end. Do not ask for their state in a loop.";
  readonly parameters = PLAN_PARAMETERS;

  constructor(private readonly deps: TaskToolDependencies) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    try {
      if (currentRequestIsLimitedDevice()) {
        return refuse(LIMITED_DEVICE_REFUSAL);
      }
      const request = {
        ...(args?.main !== undefined ? { main: args.main } : {}),
        tasks: args?.tasks,
      } as TaskPlanRequest;
      const answer = await this.deps
        .flow()
        .plan({ sessionId: context.sessionId }, request, ...ctxArgs);
      return ok(answer);
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}

/**
 * @description List the tasks under the caller with their last activity
 * @class TaskListTool
 * @extends Tool
 * @category Tools
 */
export class TaskListTool extends Tool {
  readonly name = TASK_LIST_TOOL_NAME;
  readonly description =
    "The tasks under you, with the last activity of each. Use it to answer the person, never to wait: reports arrive by themselves.";
  readonly parameters = LIST_PARAMETERS;

  constructor(private readonly deps: TaskToolDependencies) {
    super();
  }

  async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    try {
      const scope = await this.deps.flow().below(context.sessionId, ...ctxArgs);
      const callNames = await callNamesOf(...ctxArgs);
      const open: Array<Record<string, unknown>> = [];
      for (const task of scope.below) {
        if (task.status === "done" || task.status === "cancelled") continue;
        const thread = await this.deps
          .tasks()
          .thread(task.id, ...ctxArgs)
          .catch(() => []);
        const report = [...thread]
          .reverse()
          .find((row) => row.kind === "report");
        const line = lastNonEmptyLine(report?.text ?? "");
        let lastActivityAt: number | undefined;
        if (task.sessionId) {
          const history = await this.deps.sessions
            .history(task.sessionId, ...ctxArgs)
            .catch(() => []);
          const last = history[history.length - 1];
          if (last) lastActivityAt = last.ts;
        }
        open.push({
          id: task.id,
          title: task.title,
          agent: agentLabel(task, callNames),
          status: task.status,
          waiting: task.waiting,
          line,
          lastActivityAt,
        });
      }
      const ended = scope.below
        .filter(
          (task) => task.status === "done" || task.status === "cancelled"
        )
        .sort((left, right) => right.updatedAt - left.updatedAt)
        .slice(0, 50)
        .map((task) => ({
          id: task.id,
          title: task.title,
          agent: agentLabel(task, callNames),
          status: task.status,
        }));
      return ok({ open, ended });
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}

/**
 * @description Read the full report of one task under the caller
 * @class TaskReadTool
 * @extends Tool
 * @category Tools
 */
export class TaskReadTool extends Tool {
  readonly name = TASK_READ_TOOL_NAME;
  readonly description =
    "The full report of one task. Use it only when its line is not enough.";
  readonly parameters = READ_PARAMETERS;

  constructor(private readonly deps: TaskToolDependencies) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    try {
      const { target } = await belowTarget(
        this.deps,
        context,
        args?.taskId,
        ...ctxArgs
      );
      if (!target) return refuse(NOT_UNDER_YOU);
      const thread = await this.deps.tasks().thread(target.id, ...ctxArgs);
      const report = [...thread]
        .reverse()
        .find((row) => row.kind === "report");
      return ok({ taskId: target.id, report: report?.text ?? "" });
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}

/**
 * @description Tell something to the agent of one task under the caller
 * @class TaskMessageTool
 * @extends Tool
 * @category Tools
 */
export class TaskMessageTool extends Tool {
  readonly name = TASK_MESSAGE_TOOL_NAME;
  readonly description =
    "Tell something to the agent of a task. It reads it when its present turn ends.";
  readonly parameters = MESSAGE_PARAMETERS;

  constructor(private readonly deps: TaskToolDependencies) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    try {
      if (currentRequestIsLimitedDevice()) {
        return refuse(LIMITED_DEVICE_REFUSAL);
      }
      const { target } = await belowTarget(
        this.deps,
        context,
        args?.taskId,
        ...ctxArgs
      );
      if (!target) return refuse(NOT_UNDER_YOU);
      if (typeof args?.text !== "string" || !args.text.trim().length) {
        return refuse("text must be a non-empty string");
      }
      const author = await authorOf(this.deps, context.sessionId, ...ctxArgs);
      await this.deps.tasks().say(
        {
          taskId: target.id,
          kind: "message",
          author,
          text: args.text,
        },
        ...ctxArgs
      );
      const neverRan = !target.runId && !target.sessionId;
      return ok({
        delivered: neverRan ? "when it starts" : "when its turn ends",
      });
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}

/**
 * @description Stop one task under the caller and every open task below it
 * @class TaskCancelTool
 * @extends Tool
 * @category Tools
 */
export class TaskCancelTool extends Tool {
  readonly name = TASK_CANCEL_TOOL_NAME;
  readonly description =
    "Stop a task and the ones below it. Silence is not a fault: look at its last activity first.";
  readonly parameters = CANCEL_PARAMETERS;

  constructor(private readonly deps: TaskToolDependencies) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    try {
      if (currentRequestIsLimitedDevice()) {
        return refuse(LIMITED_DEVICE_REFUSAL);
      }
      const { target, below } = await belowTarget(
        this.deps,
        context,
        args?.taskId,
        ...ctxArgs
      );
      if (!target) return refuse(NOT_UNDER_YOU);
      const candidates = [target, ...descendantsOf(below, target.id)].filter(
        (task) => task.status !== "done" && task.status !== "cancelled"
      );
      const author = await authorOf(this.deps, context.sessionId, ...ctxArgs);
      const reason =
        typeof args?.reason === "string" && args.reason.trim().length
          ? args.reason
          : undefined;
      await this.deps.flow().cancel(
        target.id,
        { by: author, ...(reason ? { reason } : {}) },
        ...ctxArgs
      );
      const cancelled: string[] = [];
      for (const candidate of candidates) {
        const fresh = await this.deps
          .tasks()
          .get(candidate.id, ...ctxArgs)
          .catch(() => undefined);
        if (fresh?.status === "cancelled") cancelled.push(candidate.id);
      }
      return ok({ cancelled });
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}

/**
 * @description Register the team task tools on a registry
 * @summary Registers `task_plan`, `task_list`, `task_read`, `task_message` and
 * `task_cancel`. None asks for approval; the listener of a team turn is the one
 * that offers them, and each tool checks who calls it.
 * @param {ToolRegistry} registry - the tool registry.
 * @param {TaskToolDependencies} deps - the flow, task store and session log.
 * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
 * @returns {function(): void} an idempotent disposer of every registration.
 * @function registerTaskTools
 * @category Tools
 */
export function registerTaskTools(
  registry: ToolRegistry,
  deps: TaskToolDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  const tools: Tool[] = [
    new TaskPlanTool(deps),
    new TaskListTool(deps),
    new TaskReadTool(deps),
    new TaskMessageTool(deps),
    new TaskCancelTool(deps),
  ];
  const disposers = tools.map((tool) => registry.register(tool, ...args));
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    while (disposers.length) disposers.pop()!();
  };
}
