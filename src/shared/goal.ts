/**
 * @module shared/goal
 * @description Goal contracts shared by the server, the browser client and the plugins.
 */

/** Identifies one goal across its durable revisions. */
export type GoalId = string;

/** Compare-and-set identity for one exact goal revision. */
export interface GoalRef {
  id: GoalId;
  revision: number;
}

/** Durable lifecycle phase. Activation is process-local and separate. */
export type GoalPhase = "active" | "paused" | "blocked" | "complete";

/** Whether this live process may automatically continue an active goal. */
export type GoalActivation = "armed" | "disarmed";

/** Machine-routable and human-readable explanation for a blocked goal. */
export interface GoalBlockReason {
  code: string;
  message: string;
}

/** Full durable goal state written by every non-clear mutation. */
export interface GoalSnapshot extends GoalRef {
  objective: string;
  phase: GoalPhase;
  blockedReason?: GoalBlockReason;
  maxGoalRounds: number;
}

/** Current durable goal projection including admitted-round counters. */
export interface GoalProjection {
  goal: GoalSnapshot;
  roundsStarted: number;
  createdAt: number;
  updatedAt: number;
}

/** Detached live goal view, including process-local activation. */
export interface GoalView extends GoalSnapshot {
  roundsStarted: number;
  createdAt: number;
  updatedAt: number;
  activation: GoalActivation;
}
