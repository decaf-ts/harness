import type { MaybeContextualArg } from "@decaf-ts/core";

/**
 * Lifecycle statuses a team task can hold.
 */
export const TEAM_TASK_STATUSES = [
  "pending",
  "in_progress",
  "completed",
  "deleted",
] as const;

/**
 * One team-task lifecycle status.
 */
export type TeamTaskStatus = (typeof TEAM_TASK_STATUSES)[number];

/**
 * Mutating actions accepted by the team task service.
 */
export const TEAM_TASK_ACTIONS = [
  "claim",
  "release",
  "edit",
  "set_dependencies",
  "complete",
  "reopen",
  "reassign",
  "delete",
] as const;

/**
 * One mutating team-task action.
 */
export type TeamTaskAction = (typeof TEAM_TASK_ACTIONS)[number];

/**
 * Persisted state of one team task.
 */
export interface TeamTaskSnapshot {
  id: string;
  teamId: string;
  revision: number;
  subject: string;
  description: string;
  status: TeamTaskStatus;
  ownerId?: string;
  ownerName?: string;
  blockedBy: string[];
  writeScopes: string[];
  createdAt: number;
  updatedAt: number;
}

/**
 * Client-facing view of one team task.
 */
export interface TeamTaskView {
  id: string;
  teamId: string;
  revision: number;
  subject: string;
  description: string;
  status: TeamTaskStatus;
  ownerId?: string;
  ownerName?: string;
  blockedBy: string[];
  writeScopes: string[];
  ready: boolean;
  writeScopeWarnings: string[];
}

/**
 * Request to create a team task.
 */
export interface CreateTeamTaskRequest {
  teamId: string;
  subject: string;
  description: string;
  id?: string;
  blockedBy?: readonly string[];
  writeScopes?: readonly string[];
  ownerId?: string;
  ownerName?: string;
}

/**
 * Request to mutate a team task.
 */
export interface UpdateTeamTaskRequest {
  teamId: string;
  taskId: string;
  expectedRevision: number;
  action: TeamTaskAction;
  actorId: string;
  isLead?: boolean;
  subject?: string;
  description?: string;
  blockedBy?: readonly string[];
  writeScopes?: readonly string[];
  ownerId?: string;
  ownerName?: string;
}

/**
 * A team-task change emitted by the service.
 */
export interface TeamTaskChange {
  task: TeamTaskView;
  previousRevision?: number;
}

/**
 * Options for waiting on the next team-task change.
 */
export interface WaitForChangeOptions {
  /**
   * Team that owns the task. A task id is team-local, so pass it when two
   * teams can hold the same task id.
   */
  teamId?: string;
  afterRevision?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * One node in a team run graph.
 */
export interface TeamNode {
  id: string;
  subject: string;
  description: string;
  blockedBy?: readonly string[];
  writeScopes?: readonly string[];
  metadata?: Record<string, any>;
}

/**
 * Result produced by a team node executor.
 */
export interface TeamNodeResult {
  content: string;
  meta?: Record<string, any>;
}

/**
 * Context handed to a team node executor.
 */
export interface TeamNodeExecutionContext {
  teamId: string;
  node: TeamNode;
  task: TeamTaskView;
  signal?: AbortSignal;
  context: MaybeContextualArg<any>[];
}

/**
 * Executor contract for a team node.
 */
export interface TeamNodeExecutor {
  execute(context: TeamNodeExecutionContext): Promise<TeamNodeResult>;
}

/**
 * Request to run a team graph.
 */
export interface TeamRunRequest {
  teamId: string;
  nodes: readonly TeamNode[];
  actorId: string;
  isLead?: boolean;
  executor: TeamNodeExecutor;
  signal?: AbortSignal;
}

/**
 * Result of a team graph run.
 */
export interface TeamRunResult {
  teamId: string;
  results: Record<string, TeamNodeResult>;
  tasks: TeamTaskView[];
}
