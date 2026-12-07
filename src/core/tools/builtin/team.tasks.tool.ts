import type { MaybeContextualArg } from "@decaf-ts/core";
import type { TeamTaskService } from "../../team/TeamTaskService";
import type { TeamTaskView } from "../../team/types";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import {
  optionalString,
  renderTask,
  requireStatus,
  requireTeamString,
  requireStringArray,
  runTaskAction,
  teamIdOfArgs,
} from "./team.shared";

export const TEAM_TASK_CREATE_TOOL_NAME = "team_task_create";
export const TEAM_TASK_LIST_TOOL_NAME = "team_task_list";
export const TEAM_TASK_GET_TOOL_NAME = "team_task_get";
export const TEAM_TASK_UPDATE_TOOL_NAME = "team_task_update";

const CREATE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["subject", "description"],
  properties: {
    teamId: {
      type: "string",
      description:
        "Team identity; defaults to the calling session id (the implicit team root).",
    },
    id: {
      type: "string",
      description:
        "Optional explicit task id. Omit to allocate the next task-N id.",
    },
    subject: { type: "string", description: "Concise task title." },
    description: {
      type: "string",
      description: "Complete task details and acceptance criteria.",
    },
    blockedBy: {
      type: "array",
      items: { type: "string" },
      description: "Task ids that must complete before this task is ready.",
    },
    writeScopes: {
      type: "array",
      items: { type: "string" },
      description:
        "Advisory workspace-relative file or directory prefixes this task will touch.",
    },
  },
};

const LIST_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    teamId: { type: "string", description: "Team identity." },
    status: {
      type: "string",
      enum: ["pending", "in_progress", "completed", "deleted"],
      description: "Optional exact status filter.",
    },
    ownerId: {
      type: "string",
      description: "Optional owner session id filter.",
    },
    ready: {
      type: "boolean",
      description: "Optional readiness filter for pending tasks.",
    },
  },
};

const GET_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["taskId"],
  properties: {
    teamId: { type: "string", description: "Team identity." },
    taskId: { type: "string", description: "Shared task id." },
  },
};

const UPDATE_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["taskId", "expectedRevision", "action"],
  properties: {
    teamId: { type: "string", description: "Team identity." },
    taskId: { type: "string", description: "Shared task id." },
    expectedRevision: {
      type: "integer",
      minimum: 0,
      description: "Current task revision used as the compare-and-set precondition.",
    },
    action: {
      type: "string",
      enum: [
        "claim",
        "release",
        "edit",
        "set_dependencies",
        "complete",
        "reopen",
        "reassign",
        "delete",
      ],
      description: "Task transition to apply.",
    },
    actorId: {
      type: "string",
      description:
        "Identity performing the action; defaults to the team id.",
    },
    isLead: {
      type: "boolean",
      description:
        "Whether the caller is the Team Lead (required for reassign).",
    },
    subject: { type: "string", description: "Replacement title for edit." },
    description: {
      type: "string",
      description: "Replacement details for edit.",
    },
    blockedBy: {
      type: "array",
      items: { type: "string" },
      description: "Complete blocker list for set_dependencies.",
    },
    writeScopes: {
      type: "array",
      items: { type: "string" },
      description: "Replacement workspace-relative write scopes for edit.",
    },
    ownerId: {
      type: "string",
      description: "Owner for reassign; omit to unassign.",
    },
    ownerName: {
      type: "string",
      description: "Human-readable owner name captured for reassign or claim.",
    },
  },
};

function taskOutput(task: TeamTaskView, ...args: MaybeContextualArg<any>[]): ToolOutput {
  void args;
  return {
    content: renderTask(task),
    meta: {
      taskId: task.id,
      teamId: task.teamId,
      revision: task.revision,
      status: task.status,
      ready: task.ready,
    },
  };
}

export class TeamTaskCreateTool extends Tool {
  readonly name = TEAM_TASK_CREATE_TOOL_NAME;
  readonly description =
    "Create one unowned pending task on the shared Team task board. Add blockedBy ids to express DAG dependencies; a dependent task is ready only after every blocker completes.";
  readonly parameters = CREATE_PARAMETERS;

  constructor(private readonly teams: TeamTaskService) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const teamId = teamIdOfArgs(args ?? {}, context?.sessionId);
    const task = await this.teams.createTask(
      {
        teamId,
        subject: requireTeamString(args?.subject, "subject"),
        description: requireTeamString(args?.description, "description"),
        ...(args?.id === undefined ? {} : { id: String(args.id) }),
        blockedBy: requireStringArray(args?.blockedBy, "blockedBy"),
        writeScopes: requireStringArray(args?.writeScopes, "writeScopes"),
      },
      ...ctxArgs
    );
    return taskOutput(task);
  }
}

export class TeamTaskListTool extends Tool {
  readonly name = TEAM_TASK_LIST_TOOL_NAME;
  readonly description =
    "List shared tasks with readiness, owner, revision, blockers, and write-scope warnings. Filter by status, owner, or readiness.";
  readonly parameters = LIST_PARAMETERS;

  constructor(private readonly teams: TeamTaskService) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const teamId = teamIdOfArgs(args ?? {}, context?.sessionId);
    const status = requireStatus(args?.status);
    const ownerId = optionalString(args?.ownerId);
    const ready = typeof args?.ready === "boolean" ? args.ready : undefined;
    const tasks = (await this.teams.listTasks(teamId, ...ctxArgs)).filter(
      (task) =>
        (status === undefined || task.status === status) &&
        (ownerId === undefined || task.ownerId === ownerId) &&
        (ready === undefined || task.ready === ready)
    );
    return {
      content: JSON.stringify({ tasks }),
      meta: { teamId, count: tasks.length },
    };
  }
}

export class TeamTaskGetTool extends Tool {
  readonly name = TEAM_TASK_GET_TOOL_NAME;
  readonly description =
    "Read the complete latest value of one shared task before changing or executing it.";
  readonly parameters = GET_PARAMETERS;

  constructor(private readonly teams: TeamTaskService) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const teamId = teamIdOfArgs(args ?? {}, context?.sessionId);
    const task = await this.teams.getTask(
      teamId,
      requireTeamString(args?.taskId, "taskId"),
      ...ctxArgs
    );
    return taskOutput(task);
  }
}

export class TeamTaskUpdateTool extends Tool {
  readonly name = TEAM_TASK_UPDATE_TOOL_NAME;
  readonly description =
    "Compare-and-set a shared task action using the latest revision. Use claim to take pending ready work, then complete when done.";
  readonly parameters = UPDATE_PARAMETERS;

  constructor(private readonly teams: TeamTaskService) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const task = await runTaskAction(
      this.teams,
      args ?? {},
      context?.sessionId,
      ctxArgs
    );
    return taskOutput(task);
  }
}
