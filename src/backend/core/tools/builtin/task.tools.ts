import type { MaybeContextualArg } from "@decaf-ts/core";
import { Service } from "@decaf-ts/core";
import { currentRequestIsLimitedDevice } from "../../context/device-origin";
import type { AgentProfileService } from "../../studio/AgentProfileService";
import type { TaskService } from "../../task/TaskService";
import type {
  TaskFlowService,
  TaskPlanRequest,
  TaskAskRequest,
  TaskAnswerRequest,
} from "../../task/TaskFlowService";
import type { TaskView } from "../../task/types";
import { descendantsOf } from "../../task/graph";
import type { SessionLogService } from "../../session/SessionLogService";
import { agentCallNames } from "../../../../shared/agents";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import type { ToolRegistry } from "../ToolRegistry";
import { BoardTaskCreateTool } from "./board-task.tool";

export const TASK_PLAN_TOOL_NAME = "task_plan";
export const TASK_LIST_TOOL_NAME = "task_list";
export const TASK_READ_TOOL_NAME = "task_read";
export const TASK_MESSAGE_TOOL_NAME = "task_message";
export const TASK_CANCEL_TOOL_NAME = "task_cancel";
export const TASK_STOP_TOOL_NAME = "task_stop";
export const TASK_ASK_TOOL_NAME = "task_ask";
export const TASK_ANSWER_TOOL_NAME = "task_answer";
export const TASK_NOTE_TOOL_NAME = "task_note";
export const TASK_TALK_TOOL_NAME = "task_talk";
export const TASK_CODE_TOOL_NAME = "task_code";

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
    replace: { type: "boolean" },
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
          estimateMinutes: {
            type: "integer",
            minimum: 1,
            maximum: 10080,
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

const STOP_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["taskId", "reason"],
  properties: {
    taskId: { type: "string" },
    reason: { type: "string", minLength: 1, maxLength: 500 },
  },
};

const ASK_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["question"],
  properties: {
    question: { type: "string", minLength: 1, maxLength: 4000 },
    options: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label"],
        properties: {
          label: { type: "string" },
          consequence: { type: "string" },
          estimate: { type: "string" },
        },
      },
    },
    recommendation: { type: "string" },
    to: { type: "string" },
    followAfterMinutes: { type: "number", minimum: 5, maximum: 1440 },
  },
};

const ANSWER_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["taskId", "questionId", "answer"],
  properties: {
    taskId: { type: "string" },
    questionId: { type: "string" },
    answer: { type: "string" },
  },
};

const NOTE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["did"],
  properties: {
    did: { type: "string" },
    next: { type: "string" },
    changed: { type: "string" },
  },
};

const TALK_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["agent", "message"],
  properties: {
    agent: { type: "string" },
    message: { type: "string", minLength: 1, maxLength: 20_000 },
    mode: { type: "string", enum: ["talk", "consult"] },
  },
};

const CODE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "description"],
  properties: {
    title: { type: "string", minLength: 1, maxLength: 200 },
    description: { type: "string", minLength: 1, maxLength: 20_000 },
    acceptance: {
      type: "array",
      maxItems: 20,
      items: { type: "string", minLength: 1, maxLength: 500 },
    },
    agent: { type: "string" },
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

async function profileNamesOf(
  ...args: MaybeContextualArg<any>
): Promise<Map<string, string>> {
  try {
    const profiles = Service.get<AgentProfileService>(
      "harness-agent-profiles"
    );
    if (typeof profiles.list !== "function") return new Map();
    const list = await profiles.list(...args);
    return new Map(list.map((profile) => [profile.id, profile.name]));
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

/**
 * @description Divide the request of a lead into tasks for the agents under it
 * @class TaskPlanTool
 * @extends Tool
 * @category Tools
 */
export class TaskPlanTool extends Tool {
  readonly name = TASK_PLAN_TOOL_NAME;
  readonly description =
    "Divide the request into tasks for the agents under you. Give each task everything its agent needs: it sees only its own text. The program starts the tasks, in the order of their needs. After this call end your turn: you are woken when they end. Do not ask for their state in a loop. With replace, the list is the whole new plan of the tasks that did not start; the person sees the difference and decides.";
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
      if (args?.replace === true) {
        const callNames = await callNamesOf(...ctxArgs);
        const idByCallName = new Map<string, string>();
        for (const [id, name] of callNames) idByCallName.set(name, id);
        const list = Array.isArray(args?.tasks) ? args.tasks : [];
        const titleByKey = new Map<string, string>();
        for (const item of list) {
          if (!item || typeof item !== "object") continue;
          const key = typeof item.key === "string" ? item.key.trim() : "";
          const title = typeof item.title === "string" ? item.title.trim() : "";
          if (key && title) titleByKey.set(key, title);
        }
        const tasks = list.map((item: Record<string, unknown>) => {
          const agent = typeof item?.agent === "string" ? item.agent.trim() : "";
          const agentProfileId = agent
            ? idByCallName.get(agent) ?? agent
            : undefined;
          const needs = Array.isArray(item?.needs)
            ? (item.needs as unknown[]).map((need) =>
                titleByKey.get(String(need).trim()) ?? String(need).trim()
              )
            : undefined;
          return {
            ...(item?.id !== undefined ? { id: item.id } : {}),
            title: item?.title,
            ...(agentProfileId !== undefined ? { agentProfileId } : {}),
            ...(item?.description !== undefined
              ? { description: item.description }
              : {}),
            ...(item?.acceptance !== undefined
              ? { acceptance: item.acceptance }
              : {}),
            ...(item?.kind !== undefined ? { kind: item.kind } : {}),
            ...(item?.writes !== undefined ? { writes: item.writes } : {}),
            ...(item?.priority !== undefined ? { priority: item.priority } : {}),
            ...(item?.estimateMinutes !== undefined
              ? { estimateMinutes: item.estimateMinutes }
              : {}),
            ...(needs !== undefined ? { needs } : {}),
          };
        });
        const answer = await this.deps
          .flow()
          .proposeReplan(
            { sessionId: context.sessionId },
            { tasks: tasks as never },
            ...ctxArgs
          );
        return ok(answer);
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
          .wholeThread(task.id, ...ctxArgs)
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
        const held =
          task.stoppedBy === "person"
            ? await this.deps.flow().heldOf(task.id, ...ctxArgs)
            : 0;
        open.push({
          id: task.id,
          title: task.title,
          agent: agentLabel(task, callNames),
          status: task.status,
          waiting: task.waiting,
          ...(task.stoppedBy ? { stoppedBy: task.stoppedBy } : {}),
          ...(held > 0 ? { held } : {}),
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
      const thread = await this.deps.tasks().wholeThread(target.id, ...ctxArgs);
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
    "Tell something to the agent of a task. It reads it at once when it rests, or when its present turn ends.";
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
      const { delivered, note } = await this.deps
        .flow()
        .message(target.id, { author, text: args.text }, ...ctxArgs);
      if (delivered === "held") {
        return ok({
          delivered,
          note: "The person stopped this agent. It reads your message after the person writes to it.",
        });
      }
      if (delivered === "kept") {
        return ok({
          delivered,
          note:
            note ??
            "The agent is paused. It reads your message when it is resumed.",
        });
      }
      return ok({ delivered });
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
    "Cancel a task for good, and the ones below it. To correct an agent, use task_message; to make it stop now, task_stop.";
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
 * @description Stop the agent of one task under the caller and keep the task
 * @class TaskStopTool
 * @extends Tool
 * @category Tools
 */
export class TaskStopTool extends Tool {
  readonly name = TASK_STOP_TOOL_NAME;
  readonly description =
    "Stop the agent of a task and keep the task. What you already told it goes on: it reads it at once. Look at its last activity first: silence is not a fault.";
  readonly parameters = STOP_PARAMETERS;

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
      const reason = args?.reason;
      if (
        typeof reason !== "string" ||
        !reason.trim().length ||
        reason.length > 500
      ) {
        return refuse("reason must be between 1 and 500 characters");
      }
      const author = await authorOf(this.deps, context.sessionId, ...ctxArgs);
      await this.deps.flow().stop(
        target.id,
        { by: author, reason },
        ...ctxArgs
      );
      return ok({ stopped: true });
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}

/**
 * @description Ask for a decision a task cannot take alone
 * @class TaskAskTool
 * @extends Tool
 * @category Tools
 */
export class TaskAskTool extends Tool {
  readonly name = TASK_ASK_TOOL_NAME;
  readonly description =
    "Ask for a decision you cannot take. The question stays on your task. After it end your turn with the line STATUS: QUESTION - <the question in a few words>; the answer wakes you. Do what does not need the answer before asking.";
  readonly parameters = ASK_PARAMETERS;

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
      const request: TaskAskRequest = {
        question: args?.question,
        ...(args?.options !== undefined ? { options: args.options } : {}),
        ...(args?.recommendation !== undefined
          ? { recommendation: args.recommendation }
          : {}),
        ...(args?.to !== undefined ? { to: args.to } : {}),
        ...(args?.followAfterMinutes !== undefined
          ? { followAfterMinutes: args.followAfterMinutes }
          : {}),
      };
      const answer = await this.deps
        .flow()
        .ask(context.sessionId, request, ...ctxArgs);
      return ok(answer);
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}

/**
 * @description Answer a question another agent asked about its task
 * @class TaskAnswerTool
 * @extends Tool
 * @category Tools
 */
export class TaskAnswerTool extends Tool {
  readonly name = TASK_ANSWER_TOOL_NAME;
  readonly description =
    "Answer the question of an agent. It is woken with your answer.";
  readonly parameters = ANSWER_PARAMETERS;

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
      const taskId = typeof args?.taskId === "string" ? args.taskId : "";
      const questionId =
        typeof args?.questionId === "string" ? args.questionId : "";
      const answer =
        typeof args?.answer === "string" ? args.answer : "";
      if (!taskId || !questionId) {
        return refuse("taskId and questionId are required");
      }
      if (!answer.trim().length) {
        return refuse("answer must be a non-empty string");
      }
      const thread = await this.deps
        .tasks()
        .wholeThread(taskId, ...ctxArgs)
        .catch(() => []);
      const row = thread.find((entry) => entry.id === questionId);
      const isLabel = Boolean(
        row?.question?.options.some((option) => option.label === answer)
      );
      const input: TaskAnswerRequest = {
        by: await authorOf(this.deps, context.sessionId, ...ctxArgs),
        ...(isLabel ? { option: answer } : { text: answer }),
      };
      await this.deps.flow().answer(taskId, questionId, input, ...ctxArgs);
      return ok({ answered: true });
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}

/**
 * @description Leave a short note on the task of the caller
 * @class TaskNoteTool
 * @extends Tool
 * @category Tools
 */
export class TaskNoteTool extends Tool {
  readonly name = TASK_NOTE_TOOL_NAME;
  readonly description =
    "Leave a short note on your task: what you did, what comes next, and whether you changed your way. Call it together with your next action, never alone. It ends nothing and nobody is woken.";
  readonly parameters = NOTE_PARAMETERS;

  constructor(private readonly deps: TaskToolDependencies) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    try {
      const result = await this.deps.flow().note(
        context.sessionId,
        {
          did: args?.did,
          ...(args?.next !== undefined ? { next: args.next } : {}),
          ...(args?.changed !== undefined ? { changed: args.changed } : {}),
        },
        ...ctxArgs
      );
      return ok(result);
    } catch (error: unknown) {
      return ok({
        noted: false,
        why: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/**
 * @description Ask another agent with `task_talk`
 * @class TaskTalkTool
 * @extends Tool
 * @category Tools
 */
export class TaskTalkTool extends Tool {
  readonly name = TASK_TALK_TOOL_NAME;
  readonly description =
    "Ask another agent. `talk`: it works with its own tools and answers you. `consult`: it only answers, from what it knows or can read. It sees only your message, so give all it needs. You are woken once, when everyone you asked has answered. Do not ask for its state in a loop, and do not ask again what you already asked. Agents you ask with `talk` work in your folder: never let two of them, or you and one of them, change the same files at the same time.";
  readonly parameters = TALK_PARAMETERS;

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
      const agent = typeof args?.agent === "string" ? args.agent.trim() : "";
      if (!agent) return refuse("agent must be a non-empty string");
      const mode = args?.mode === undefined ? "talk" : args.mode;
      if (mode !== "talk" && mode !== "consult") {
        return refuse("mode must be talk or consult");
      }
      const message = typeof args?.message === "string" ? args.message : "";
      const callNames = await callNamesOf(...ctxArgs);
      let agentProfileId = agent;
      for (const [id, callName] of callNames) {
        if (callName === agent) {
          agentProfileId = id;
          break;
        }
      }
      const asked = await this.deps
        .flow()
        .talk(
          { sessionId: context.sessionId },
          {
            agentProfileId,
            text: message,
            ...(mode === "consult" ? { answerOnly: true } : {}),
          },
          ...ctxArgs
        );
      return ok({
        asked: callNames.get(agentProfileId) ?? agent,
        taskId: asked.taskId,
        note: asked.existing
          ? "You already asked this. The answer arrives by itself."
          : "The answer arrives by itself. End your turn, or go on with what does not need it.",
      });
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}

/**
 * @description Ask for a change of code with `task_code`
 * @class TaskCodeTool
 * @extends Tool
 * @category Tools
 */
export class TaskCodeTool extends Tool {
  readonly name = TASK_CODE_TOOL_NAME;
  readonly description =
    "Ask for a change of code. It becomes a card with a folder and a branch of its own, checks, a review and an approval. You do not edit the files of the person yourself. Say what has to change, how to know that it is done, and what must not be touched. Without `agent` you do it yourself, in that folder.";
  readonly parameters = CODE_PARAMETERS;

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
      const callNames = await callNamesOf(...ctxArgs);
      const agent = typeof args?.agent === "string" ? args.agent.trim() : "";
      let agentProfileId: string | undefined;
      if (agent) {
        agentProfileId = agent;
        for (const [id, callName] of callNames) {
          if (callName === agent) {
            agentProfileId = id;
            break;
          }
        }
      }
      const asked = await this.deps.flow().askCode(
        { sessionId: context.sessionId },
        {
          title: typeof args?.title === "string" ? args.title : "",
          description:
            typeof args?.description === "string" ? args.description : "",
          ...(args?.acceptance !== undefined
            ? { acceptance: args.acceptance }
            : {}),
          ...(agentProfileId !== undefined ? { agentProfileId } : {}),
        },
        ...ctxArgs
      );
      const profileNames = await profileNamesOf(...ctxArgs);
      return ok({
        asked: profileNames.get(asked.agentId) ?? callNames.get(asked.agentId) ?? asked.agentId,
        agent: callNames.get(asked.agentId) ?? asked.agentId,
        taskId: asked.taskId,
        note: asked.existing
          ? "You already asked for this. You are woken when it ends."
          : "It is a card on the board now. You are woken when it is merged, refused or blocked. End your turn, or go on with what does not need it.",
      });
    } catch (error: unknown) {
      return refuse(error);
    }
  }
}

/**
 * @description Register the team task tools on a registry
 * @summary Registers `task_plan`, `task_list`, `task_read`, `task_message`,
 * `task_cancel`, `task_stop`, `task_ask`, `task_answer`, `task_note`,
 * `task_talk`, `task_code` and `board_task_create`. None asks for approval; the
 * listener of a team turn is the one that offers them, and each tool checks who
 * calls it.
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
    new TaskStopTool(deps),
    new TaskAskTool(deps),
    new TaskAnswerTool(deps),
    new TaskNoteTool(deps),
    new TaskTalkTool(deps),
    new TaskCodeTool(deps),
    new BoardTaskCreateTool(deps),
  ];
  const disposers = tools.map((tool) => registry.register(tool, ...args));
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    while (disposers.length) disposers.pop()!();
  };
}
