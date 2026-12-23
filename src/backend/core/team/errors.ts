import { HarnessError } from "../../../shared/errors";
import type { TeamNode, TeamNodeResult } from "./types";

export type TeamErrorCode =
  | "TEAM_INVALID_ARGUMENT"
  | "TEAM_INVALID_WRITE_SCOPE"
  | "TEAM_TASK_NOT_FOUND"
  | "TEAM_TASK_DELETED"
  | "TEAM_TASK_LIMIT"
  | "TEAM_TASK_STALE_REVISION"
  | "TEAM_TASK_UNAUTHORIZED"
  | "TEAM_TASK_ALREADY_CLAIMED"
  | "TEAM_TASK_BLOCKED"
  | "TEAM_TASK_INVALID_TRANSITION"
  | "TEAM_TASK_HAS_DEPENDENTS"
  | "TEAM_TASK_DEPENDENCY_CYCLE"
  | "TEAM_LEAD_REQUIRED"
  | "TEAM_WAIT_TIMEOUT"
  | "TEAM_WAIT_ABORTED"
  | "TEAM_NODE_FAILED"
  | "TEAM_RUN_INVALID"
  | "TEAM_PERSISTENCE_UNCONFIRMED";

const STATUS_BY_CODE: Record<TeamErrorCode, number> = {
  TEAM_INVALID_ARGUMENT: 400,
  TEAM_INVALID_WRITE_SCOPE: 400,
  TEAM_TASK_NOT_FOUND: 404,
  TEAM_TASK_DELETED: 409,
  TEAM_TASK_LIMIT: 409,
  TEAM_TASK_STALE_REVISION: 409,
  TEAM_TASK_UNAUTHORIZED: 403,
  TEAM_TASK_ALREADY_CLAIMED: 409,
  TEAM_TASK_BLOCKED: 409,
  TEAM_TASK_INVALID_TRANSITION: 409,
  TEAM_TASK_HAS_DEPENDENTS: 409,
  TEAM_TASK_DEPENDENCY_CYCLE: 400,
  TEAM_LEAD_REQUIRED: 403,
  TEAM_WAIT_TIMEOUT: 408,
  TEAM_WAIT_ABORTED: 499,
  TEAM_NODE_FAILED: 500,
  TEAM_RUN_INVALID: 400,
  TEAM_PERSISTENCE_UNCONFIRMED: 500,
};

export class TeamError extends HarnessError {
  readonly teamCode: TeamErrorCode;

  constructor(msg: string | Error | unknown, code: TeamErrorCode) {
    super(msg, `TeamError.${code}`, STATUS_BY_CODE[code]);
    this.teamCode = code;
  }
}

export interface TeamRunFailureDetails {
  teamId: string;
  node: TeamNode;
  taskId?: string;
  completed: string[];
  results: Record<string, TeamNodeResult>;
  cause?: unknown;
}

export class TeamRunError extends TeamError {
  readonly teamId: string;
  readonly nodeId: string;
  readonly taskId?: string;
  readonly completed: string[];
  readonly results: Record<string, TeamNodeResult>;
  override readonly cause?: unknown;

  constructor(message: string, details: TeamRunFailureDetails) {
    super(message, "TEAM_NODE_FAILED");
    this.teamId = details.teamId;
    this.nodeId = details.node.id;
    this.taskId = details.taskId;
    this.completed = [...details.completed];
    this.results = { ...details.results };
    this.cause = details.cause;
  }
}
