import { HarnessError } from "../../../shared/errors";
import type { GoalTurnAuthority, GoalView } from "./types";

/** Stable machine-routable goal-tool authority failure classes. */
export type GoalToolErrorCode =
  | "GOAL_TOOL_DRIVER_REQUIRED"
  | "GOAL_TOOL_AUTHORITY_REQUIRED"
  | "GOAL_TOOL_RESUME_PAUSED"
  | "GOAL_TOOL_BLOCK_THRESHOLD"
  | "GOAL_TOOL_INVALID_UPDATE";

/** Structured goal-tool failure surfaced to the caller and the model. */
export class GoalToolError extends HarnessError {
  readonly reason: GoalToolErrorCode;

  constructor(
    message: string,
    reason: GoalToolErrorCode,
    status: number = 403
  ) {
    super(message, "GoalToolError", status);
    this.reason = reason;
  }
}

/**
 * Reject a state-changing goal tool without an open turn boundary.
 *
 * @param {Object} authority - the resolved turn authority, if any.
 * @return {void}
 */
export function requireTurn(
  authority: GoalTurnAuthority | undefined
): asserts authority is GoalTurnAuthority {
  if (authority === undefined) {
    throw new GoalToolError(
      "goal tools require an open model turn",
      "GOAL_TOOL_DRIVER_REQUIRED"
    );
  }
}

/**
 * Require authority originating in a direct human turn.
 *
 * @param {Object} authority - the resolved turn authority, if any.
 * @return {void}
 */
export function requireDirectHuman(
  authority: GoalTurnAuthority | undefined
): asserts authority is { kind: "direct-human" } {
  requireTurn(authority);
  if (authority.kind !== "direct-human") {
    throw new GoalToolError(
      "this goal operation requires a direct human turn on a top-level agent",
      "GOAL_TOOL_AUTHORITY_REQUIRED"
    );
  }
}

/**
 * Resolve completion authority from either direct human input or the exact
 * admitted continuation round of the current goal.
 */
export function completionAuthority(
  authority: GoalTurnAuthority | undefined,
  goal: GoalView
): GoalTurnAuthority {
  requireTurn(authority);
  if (authority.kind === "direct-human") return authority;
  const source = authority.source;
  if (
    source.goalId === goal.id &&
    source.revision === goal.revision &&
    source.round === goal.roundsStarted
  ) {
    return authority;
  }
  throw new GoalToolError(
    "complete and blocked require a direct human turn or the current goal round",
    "GOAL_TOOL_AUTHORITY_REQUIRED"
  );
}
