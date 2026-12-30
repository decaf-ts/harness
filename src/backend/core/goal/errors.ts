import { HarnessError } from "../../../shared/errors";
import type { GoalErrorCode } from "./types";

/**
 * Typed goal failure. Extends {@link HarnessError} so the decaf error hierarchy
 * and HTTP status mapping are preserved; the machine-routable class is exposed
 * as `reason` because the inherited numeric `code` is the HTTP status.
 */
export class GoalError extends HarnessError {
  readonly reason: GoalErrorCode;

  constructor(
    message: string,
    reason: GoalErrorCode,
    status: number = 409
  ) {
    super(message, "GoalError", status);
    this.reason = reason;
  }
}
