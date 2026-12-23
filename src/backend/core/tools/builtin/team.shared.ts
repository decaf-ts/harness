import type { MaybeContextualArg } from "@decaf-ts/core";
import type { SubagentService } from "../../subagent/SubagentService";
import { HarnessError } from "../../../../shared/errors";
import type { TeamRunner } from "../../team/TeamRunner";
import type { TeamTaskService } from "../../team/TeamTaskService";
import type {
  TeamNodeExecutor,
  TeamTaskStatus,
  TeamTaskView,
} from "../../team/types";

export interface TeamToolDependencies {
  teams: TeamTaskService;
  runner?: TeamRunner;
  subagents?: SubagentService;
  executor?: TeamNodeExecutor;
  provider?: "spawn" | "fork";
  systemPrompt?: string;
  maxSteps?: number;
}

export type TeamToolErrorCode =
  | "INVALID_REQUEST"
  | "NOT_FOUND"
  | "UNAVAILABLE";

const STATUS_BY_CODE: Record<TeamToolErrorCode, number> = {
  INVALID_REQUEST: 400,
  NOT_FOUND: 404,
  UNAVAILABLE: 503,
};

export class TeamToolError extends HarnessError {
  readonly teamToolCode: TeamToolErrorCode;

  constructor(msg: string, code: TeamToolErrorCode = "INVALID_REQUEST") {
    super(msg, `TeamToolError.${code}`, STATUS_BY_CODE[code]);
    this.teamToolCode = code;
  }
}

export function requireTeamString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TeamToolError(`${label} must be a non-empty string`);
  }
  return value.trim();
}

export function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

export function requireStringArray(
  value: unknown,
  label: string
): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new TeamToolError(`${label} must be an array of strings`);
  }
  return value as string[];
}

export function requireObjectArray(
  value: unknown,
  label: string
): Record<string, any>[] {
  if (!Array.isArray(value)) {
    throw new TeamToolError(`${label} must be an array of objects`);
  }
  return value.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new TeamToolError(`${label} must be an array of objects`);
    }
    return item as Record<string, any>;
  });
}

export function requireStatus(value: unknown): TeamTaskStatus | undefined {
  if (value === undefined) return undefined;
  if (
    value === "pending" ||
    value === "in_progress" ||
    value === "completed" ||
    value === "deleted"
  ) {
    return value;
  }
  throw new TeamToolError(
    "status must be pending, in_progress, completed, or deleted"
  );
}

export function teamIdOfArgs(
  args: Record<string, any>,
  contextSessionId: string | undefined
): string {
  return requireTeamString(
    args?.teamId ?? contextSessionId,
    "teamId (or a calling session id)"
  );
}

export function renderTask(task: TeamTaskView): string {
  return JSON.stringify(task);
}

export async function runTaskAction(
  teams: TeamTaskService,
  args: Record<string, any>,
  contextSessionId: string | undefined,
  ctxArgs: MaybeContextualArg<any>[]
): Promise<TeamTaskView> {
  const teamId = teamIdOfArgs(args, contextSessionId);
  const taskId = requireTeamString(args?.taskId, "taskId");
  const action = requireTeamString(args?.action, "action");
  const expectedRevision = args?.expectedRevision;
  if (
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0
  ) {
    throw new TeamToolError(
      "expectedRevision must be a non-negative safe integer"
    );
  }
  return teams.updateTask(
    {
      teamId,
      taskId,
      expectedRevision,
      action: action as any,
      actorId: optionalString(args?.actorId) ?? teamId,
      ...(args?.isLead === undefined ? {} : { isLead: args.isLead === true }),
      ...(args?.subject === undefined
        ? {}
        : { subject: String(args.subject) }),
      ...(args?.description === undefined
        ? {}
        : { description: String(args.description) }),
      ...(args?.blockedBy === undefined
        ? {}
        : { blockedBy: requireStringArray(args.blockedBy, "blockedBy") }),
      ...(args?.writeScopes === undefined
        ? {}
        : { writeScopes: requireStringArray(args.writeScopes, "writeScopes") }),
      ...(args?.ownerId === undefined
        ? {}
        : { ownerId: String(args.ownerId) }),
      ...(args?.ownerName === undefined
        ? {}
        : { ownerName: String(args.ownerName) }),
    },
    ...ctxArgs
  );
}
