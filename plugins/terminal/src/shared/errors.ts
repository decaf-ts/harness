import {
  BaseError,
  InternalError,
  NotFoundError,
} from "@decaf-ts/db-decorators";

/**
 * @description Base error for terminal plugin failures
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries
 * a name and HTTP-style code. Use it directly for generic failures or subclass
 * it for a specific contract.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="TerminalError"] - the error name.
 * @param {number} [code=500] - the status code associated with the failure.
 * @class TerminalError
 * @extends InternalError
 * @category Plugins
 * @example
 * ```typescript
 * import { TerminalError } from "@decaf-ts/harness-terminal";
 *
 * throw new TerminalError("terminal interaction is invalid", "TerminalValidationError", 400);
 * ```
 */
export class TerminalError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "TerminalError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a terminal interaction id cannot be read or is no
 * longer pending
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class TerminalInteractionNotFoundError
 * @extends NotFoundError
 * @category Plugins
 */
export class TerminalInteractionNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Raised when a pending terminal interaction is cancelled, aborted,
 * or timed out while a caller is waiting
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class TerminalRequestCancelledError
 * @extends InternalError
 * @category Plugins
 */
export class TerminalRequestCancelledError extends InternalError {
  constructor(msg: string | Error | unknown) {
    super(msg, "TerminalRequestCancelledError", 409);
  }
}

/**
 * @description Raised when a user-question request is made without a provider
 * holding the exclusive question seat
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class QuestionSeatOccupiedError
 * @extends InternalError
 * @category Plugins
 */
export class QuestionSeatOccupiedError extends InternalError {
  constructor(msg: string | Error | unknown) {
    super(msg, "QuestionSeatOccupiedError", 409);
  }
}

/**
 * @description Raised when an interactive approval cannot be obtained, so the
 * tool guard must fail closed
 * @summary Used for disabled approvals, a missing session id, timeouts, aborts,
 * and cancellations. The tool guard treats it as a denial, never an allow.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class ApprovalUnavailableError
 * @extends InternalError
 * @category Plugins
 */
export class ApprovalUnavailableError extends InternalError {
  constructor(msg: string | Error | unknown) {
    super(msg, "ApprovalUnavailableError", 503);
  }
}

/**
 * @description Raised when a session already has the maximum number of live
 * user terminals (`terminal-limit`, 409)
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class TerminalLimitError
 * @extends TerminalError
 * @category Plugins
 */
export class TerminalLimitError extends TerminalError {
  constructor(msg: string | Error | unknown) {
    super(msg, "TerminalLimitError", 409);
  }
}

/**
 * @description Raised when the configured or resolved shell executable cannot
 * be found (`shell-not-found`, 422)
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class ShellNotFoundError
 * @extends TerminalError
 * @category Plugins
 */
export class ShellNotFoundError extends TerminalError {
  constructor(msg: string | Error | unknown) {
    super(msg, "ShellNotFoundError", 422);
  }
}

/**
 * @description Raised when the native terminal backend cannot be loaded
 * (`terminal-unavailable`, 503)
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class TerminalUnavailableError
 * @extends TerminalError
 * @category Plugins
 */
export class TerminalUnavailableError extends TerminalError {
  constructor(msg: string | Error | unknown) {
    super(msg, "TerminalUnavailableError", 503);
  }
}

/**
 * @description Raised when input is sent to a terminal whose program ended
 * (`terminal-exited`, 409)
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class TerminalExitedError
 * @extends TerminalError
 * @category Plugins
 */
export class TerminalExitedError extends TerminalError {
  constructor(msg: string | Error | unknown) {
    super(msg, "TerminalExitedError", 409);
  }
}

/**
 * @description Raised when a live terminal id is unknown to the server
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class TerminalNotFoundError
 * @extends NotFoundError
 * @category Plugins
 */
export class TerminalNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Normalize an unknown failure into a terminal `BaseError`
 * @summary Returns a `BaseError` unchanged; otherwise wraps the message or
 * stringified value in a {@link TerminalError} prefixed with `message`. Use it
 * at service boundaries so no raw `Error` escapes the plugin.
 * @param {unknown} error - the caught value.
 * @param {string} message - the context prefix for a wrapped failure.
 * @param {string} [name="TerminalError"] - the error name for the wrapper.
 * @returns {BaseError} the original or wrapped decaf error.
 * @function asTerminalError
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function asTerminalError(
  error: unknown,
  message: string,
  name: string = "TerminalError"
): BaseError {
  if (error instanceof BaseError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new TerminalError(`${message}: ${detail}`, name);
}
