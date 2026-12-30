/**
 * Domain types for persisted same-session goals.
 */
import type {
  GoalId,
  GoalRef,
  GoalSnapshot,
  GoalView,
} from "../../../shared/goal";

export type {
  GoalActivation,
  GoalBlockReason,
  GoalId,
  GoalPhase,
  GoalProjection,
  GoalRef,
  GoalSnapshot,
  GoalView,
} from "../../../shared/goal";

/** Durable session event carrying one whole-value goal mutation or clear tombstone. */
export const GOAL_CHANGE_EVENT = "goal/change";

/** Live notification emitted after a durable goal mutation commits. */
export const GOAL_CHANGED_EVENT = "goal/changed";

/** Live notification emitted when the process-local activation changes without a durable mutation. */
export const GOAL_ACTIVATION_EVENT = "goal/activation";

/** Version of the durable `goal/change` payload vocabulary. */
export const GOAL_CHANGE_VERSION = 1 as const;

/** Default round cap applied when a create request omits its own. */
export const DEFAULT_MAX_GOAL_ROUNDS = 256;

/** Goal state-changing verbs recorded in the durable change. */
export type GoalOperation =
  | "create"
  | "edit"
  | "pause"
  | "resume"
  | "complete"
  | "block"
  | "clear";

/** Message attribution for admitted continuation rounds. */
export interface GoalMessageSource {
  kind: "goal";
  goalId: GoalId;
  revision: number;
  round: number;
}

/** Full-snapshot goal mutation committed by a durable `goal/change` event. */
export interface GoalSnapshotChange {
  kind: "goal/change";
  version: 1;
  operation: Exclude<GoalOperation, "clear">;
  goal: GoalSnapshot;
  roundsStarted: number;
  createdAt: number;
  updatedAt: number;
}

/** Tombstone retained when the current goal is cleared. */
export interface GoalClearChange {
  kind: "goal/change";
  version: 1;
  operation: "clear";
  cleared: GoalRef;
  clearedAt: number;
}

/** Durable change union carried by the `goal/change` session event. */
export type GoalChange = GoalSnapshotChange | GoalClearChange;

/** Live notification after one durable goal mutation commits. */
export interface GoalChanged {
  sessionId: string;
  operation: GoalOperation;
  ref: GoalRef;
  goal?: GoalView;
}

/** Input whose omitted round cap is resolved by the service configuration. */
export interface CreateGoalRequest {
  objective: string;
  maxGoalRounds?: number;
}

/** Fields changed by an edit; at least one must be present. */
export interface EditGoalRequest {
  objective?: string;
  maxGoalRounds?: number;
}

/** Pure replay result over a durable session log. */
export interface FoldedGoal {
  goal?: GoalSnapshot;
  roundsStarted: number;
  createdAt?: number;
  updatedAt?: number;
  lastRef?: GoalRef;
}

/** Deployment defaults for goal creation. */
export interface GoalServiceConfig {
  defaultMaxGoalRounds?: number;
}

/** Validated, detached goal service defaults. */
export interface ResolvedGoalServiceConfig {
  defaultMaxGoalRounds: number;
}

/** Stable machine-routable goal failure classes. */
export type GoalErrorCode =
  | "GOAL_NOT_FOUND"
  | "GOAL_ALREADY_EXISTS"
  | "GOAL_STALE_REVISION"
  | "GOAL_INVALID_OBJECTIVE"
  | "GOAL_INVALID_MAX_ROUNDS"
  | "GOAL_INVALID_BLOCK_REASON"
  | "GOAL_INVALID_EDIT"
  | "GOAL_INVALID_TRANSITION"
  | "GOAL_STATE_CORRUPT";

/** Authority proven by the open turn that invoked a goal tool. */
export type GoalTurnAuthority =
  | { kind: "direct-human" }
  | { kind: "goal-round"; source: GoalMessageSource };

/** One continuation round ready to be admitted into the agent loop. */
export interface GoalRound {
  goal: GoalView;
  round: number;
  message: {
    id: string;
    role: "user";
    content: string;
    source: GoalMessageSource;
  };
}
