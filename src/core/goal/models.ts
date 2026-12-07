import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type {
  GoalBlockReason,
  GoalPhase,
  GoalSnapshot,
} from "./types";

/**
 * Decorated durable goal snapshot.
 *
 * Goal state is persisted event-sourced through the session log rather than a
 * dedicated repository, so this model records the snapshot vocabulary and keeps
 * the durable payload shaped by the model decorators.
 */
@table("harness_goals")
@model()
export class Goal extends Model {
  constructor(data?: ModelArg<Goal>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  revision!: number;

  @required()
  @column()
  objective!: string;

  @required()
  @column()
  phase!: GoalPhase;

  @required()
  @column()
  maxGoalRounds!: number;

  @prop()
  blockedCode?: string;

  @prop()
  blockedMessage?: string;
}

/** Convert one goal snapshot into its decorated model. */
export function fromGoalSnapshot(snapshot: GoalSnapshot): Goal {
  return new Goal({
    id: snapshot.id,
    revision: snapshot.revision,
    objective: snapshot.objective,
    phase: snapshot.phase,
    maxGoalRounds: snapshot.maxGoalRounds,
    blockedCode: snapshot.blockedReason?.code,
    blockedMessage: snapshot.blockedReason?.message,
  });
}

/** Convert one decorated goal model back into its detached snapshot. */
export function toGoalSnapshot(goal: Goal): GoalSnapshot {
  const blockedReason = resolveBlockedReason(goal);
  return {
    id: goal.id,
    revision: goal.revision,
    objective: goal.objective,
    phase: goal.phase,
    maxGoalRounds: goal.maxGoalRounds,
    ...(blockedReason ? { blockedReason } : {}),
  };
}

/** Normalize a snapshot through its decorated model before it is persisted. */
export function normalizeGoalSnapshot(snapshot: GoalSnapshot): GoalSnapshot {
  return toGoalSnapshot(fromGoalSnapshot(snapshot));
}

function resolveBlockedReason(goal: Goal): GoalBlockReason | undefined {
  if (goal.blockedCode === undefined || goal.blockedMessage === undefined) {
    return undefined;
  }
  return { code: goal.blockedCode, message: goal.blockedMessage };
}
