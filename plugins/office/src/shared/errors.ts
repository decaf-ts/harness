/**
 * @module harness-office/shared/errors
 * @summary Structured failure hierarchy for the office plugin. Every failure
 * extends a decaf `BaseError` subclass so HTTP-aware consumers can map it and
 * so no raw `Error` escapes the plugin boundary.
 */
import {
  BaseError,
  InternalError,
  NotFoundError,
} from "@decaf-ts/db-decorators";
import type { OfficeFailureReason } from "./contracts";

/**
 * @description Base error for office plugin failures.
 * @summary Carries a stable {@link OfficeFailureReason} in addition to the decaf
 * name and HTTP-style code, so tools can map engine failures without parsing
 * messages.
 * @class OfficeError
 * @extends InternalError
 */
export class OfficeError extends InternalError {
  /** Stable classification of the failure. */
  readonly reason: OfficeFailureReason;

  /**
   * @param {string | Error | unknown} msg - failure message or cause.
   * @param {OfficeFailureReason} [reason="failed"] - stable classification.
   * @param {string} [name="OfficeError"] - error name.
   * @param {number} [code=500] - HTTP-style status code.
   */
  constructor(
    msg: string | Error | unknown,
    reason: OfficeFailureReason = "failed",
    name: string = "OfficeError",
    code: number = 500
  ) {
    super(msg, name, code);
    this.name = name;
    this.reason = reason;
  }
}

/**
 * @description Raised when office arguments or settings are malformed.
 * @class OfficeValidationError
 * @extends OfficeError
 */
export class OfficeValidationError extends OfficeError {
  constructor(msg: string | Error | unknown) {
    super(msg, "invalid-request", "OfficeValidationError", 400);
  }
}

/**
 * @description Raised when a requested document does not exist.
 * @class OfficeNotFoundError
 * @extends NotFoundError
 */
export class OfficeNotFoundError extends NotFoundError {
  /** Stable classification of the failure. */
  readonly reason: OfficeFailureReason = "source-changed";

  constructor(msg: string | Error | unknown) {
    super(msg);
    this.name = "OfficeNotFoundError";
  }
}

/**
 * @description Raised when an extension or requested output format is not
 * supported for the operation.
 * @class OfficeUnsupportedError
 * @extends OfficeError
 */
export class OfficeUnsupportedError extends OfficeError {
  constructor(msg: string | Error | unknown) {
    super(msg, "unsupported-format", "OfficeUnsupportedError", 415);
  }
}

/**
 * @description Raised when the source exceeds the configured input cap.
 * @class OfficeInputTooLargeError
 * @extends OfficeError
 */
export class OfficeInputTooLargeError extends OfficeError {
  constructor(msg: string | Error | unknown) {
    super(msg, "input-too-large", "OfficeInputTooLargeError", 413);
  }
}

/**
 * @description Raised when the output exceeds the configured output cap.
 * @class OfficeOutputTooLargeError
 * @extends OfficeError
 */
export class OfficeOutputTooLargeError extends OfficeError {
  constructor(msg: string | Error | unknown) {
    super(msg, "output-too-large", "OfficeOutputTooLargeError", 413);
  }
}

/**
 * @description Raised when the conversion queue is saturated.
 * @class OfficeBusyError
 * @extends OfficeError
 */
export class OfficeBusyError extends OfficeError {
  constructor(msg: string | Error | unknown) {
    super(msg, "busy", "OfficeBusyError", 429);
  }
}

/**
 * @description Raised when an operation exceeds its deadline.
 * @class OfficeTimeoutError
 * @extends OfficeError
 */
export class OfficeTimeoutError extends OfficeError {
  constructor(msg: string | Error | unknown) {
    super(msg, "timeout", "OfficeTimeoutError", 504);
  }
}

/**
 * @description Raised when the caller cancels an operation.
 * @class OfficeCancelledError
 * @extends OfficeError
 */
export class OfficeCancelledError extends OfficeError {
  constructor(msg: string | Error | unknown = "The office operation was cancelled") {
    super(msg, "cancelled", "OfficeCancelledError", 499);
  }
}

/**
 * @description Raised when the sandbox refuses to run or cannot confine the
 * engine process.
 * @class OfficeSandboxError
 * @extends OfficeError
 */
export class OfficeSandboxError extends OfficeError {
  constructor(
    msg: string | Error | unknown,
    reason: OfficeFailureReason = "sandbox-denied"
  ) {
    super(msg, reason, "OfficeSandboxError", reason === "unavailable" ? 503 : 403);
  }
}

/**
 * @description Raised when the office plugin is disabled by configuration.
 * @class OfficeDisabledError
 * @extends OfficeError
 */
export class OfficeDisabledError extends OfficeError {
  constructor(msg: string | Error | unknown) {
    super(msg, "unavailable", "OfficeDisabledError", 403);
  }
}

/**
 * @description Coerce an unknown failure into an office {@link BaseError}.
 * @summary Passes an existing `BaseError` through unchanged; otherwise wraps
 * the message in an {@link OfficeError} with the supplied reason.
 * @param {unknown} error - the caught failure.
 * @param {string} message - leading context message.
 * @param {OfficeFailureReason} [reason="failed"] - classification of the wrapper.
 * @returns {BaseError} the original or wrapped decaf error.
 * @function asOfficeError
 */
export function asOfficeError(
  error: unknown,
  message: string,
  reason: OfficeFailureReason = "failed"
): BaseError {
  if (error instanceof BaseError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new OfficeError(`${message}: ${detail}`, reason);
}
