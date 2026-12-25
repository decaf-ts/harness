import { HarnessError } from "../../../shared/errors";
import type { InteractionEndReason } from "./types";

export class InteractionError extends HarnessError {
  constructor(
    message: string | Error | unknown,
    name: string = "InteractionError",
    code: number = 500
  ) {
    super(message, name, code);
  }
}

export class InteractionValidationError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "InteractionValidationError", 400);
  }
}

export class InteractionNotFoundError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "InteractionNotFoundError", 404);
  }
}

export class InteractionConflictError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "InteractionConflictError", 409);
  }
}

export class InteractionCancelledError extends InteractionError {
  /**
   * @description Structured reason the interaction ended, for callers that must
   * not search the human-readable message.
   */
  readonly reason: InteractionEndReason;

  /**
   * @description Create a cancelled-interaction failure
   * @param {string | Error | unknown} message - the human-readable reason.
   * @param {InteractionEndReason} [reason="cancelled"] - the structured end reason.
   */
  constructor(
    message: string | Error | unknown,
    reason: InteractionEndReason = "cancelled"
  ) {
    super(message, "InteractionCancelledError", 409);
    this.reason = reason;
  }
}

/**
 * @description Failure (409) raised when a sub-agent tries to ask the user
 * @summary Human questions belong to the root conversation; a live sub-agent
 * must report the unresolved question in its final result to its parent.
 * @class InteractionDelegatedError
 * @category Interaction
 */
export class InteractionDelegatedError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "UserQuestionError", 409);
  }
}

export class ApprovalUnavailableError extends InteractionError {
  constructor(message: string | Error | unknown) {
    super(message, "ApprovalUnavailableError", 503);
  }
}

/**
 * @description Failure (503) raised when a question has no surface that can answer it
 * @summary A headless run, the SDK and ACP have no way to answer. The default
 * message is written for the agent.
 * @class QuestionUnavailableError
 * @category Interaction
 */
export class QuestionUnavailableError extends InteractionError {
  constructor(
    message:
      | string
      | Error
      | unknown = "Nobody can answer questions in this run: no user interface is attached. Do not ask again. Go on with your best judgement and say in your final answer what you assumed."
  ) {
    super(message, "QuestionUnavailableError", 503);
  }
}

export class PermissionPresetError extends InteractionError {
  constructor(message: string | Error | unknown, code: number = 400) {
    super(message, "PermissionPresetError", code);
  }
}
