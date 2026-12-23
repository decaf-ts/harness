import { HarnessError } from "../../../shared/errors";
import type { PlanModeErrorCode } from "./types";

/**
 * @description Typed plan-mode failure
 * @summary Extends {@link HarnessError} so it keeps the decaf error hierarchy
 * and HTTP status mapping. The machine-routable class is exposed as `reason`
 * because the inherited numeric `code` is the HTTP status.
 * @class PlanModeError
 * @category Plan
 * @example
 * ```typescript
 * throw new PlanModeError("exit_plan_mode is only available in plan mode", "PLAN_NOT_ACTIVE", 409);
 * ```
 */
export class PlanModeError extends HarnessError {
  /**
   * @description Machine-routable plan-mode failure class
   * @type {PlanModeErrorCode}
   */
  readonly reason: PlanModeErrorCode;

  /**
   * @description Create a typed plan-mode failure
   * @param {string} message - the caller-facing reason and next step.
   * @param {PlanModeErrorCode} reason - the failure class.
   * @param {number} [status=409] - HTTP status mapped by the decaf error.
   */
  constructor(
    message: string,
    reason: PlanModeErrorCode,
    status: number = 409
  ) {
    super(message, "PlanModeError", status);
    this.reason = reason;
  }
}
