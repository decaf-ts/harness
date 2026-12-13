import {
  BaseError,
  InternalError,
  NotFoundError,
} from "@decaf-ts/db-decorators";

/**
 * @description Base error for session auto-resume failures
 * @summary Extends the decaf `InternalError` hierarchy with a stable name and
 * HTTP-style code so no raw `Error` escapes the plugin.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="SessionAutoResumeError"] - the error name.
 * @param {number} [code=500] - the associated status code.
 * @class SessionAutoResumeError
 * @extends InternalError
 * @category Plugins
 * @example
 * ```typescript
 * import { SessionAutoResumeError } from "@decaf-ts/harness-session-auto-resume";
 *
 * throw new SessionAutoResumeError("recovery state could not be read");
 * ```
 */
export class SessionAutoResumeError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "SessionAutoResumeError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a recovery decision payload is malformed
 * @summary Carries the `400` code so `for-nest` maps it to a client error.
 * @param {string | Error | unknown} msg - the validation failure.
 * @class SessionAutoResumeValidationError
 * @extends SessionAutoResumeError
 * @category Plugins
 */
export class SessionAutoResumeValidationError extends SessionAutoResumeError {
  constructor(msg: string | Error | unknown) {
    super(msg, "SessionAutoResumeValidationError", 400);
  }
}

/**
 * @description Raised when a recovery run report cannot be found
 * @summary Extends the decaf `NotFoundError` so `for-nest` maps it to `404`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class SessionAutoResumeNotFoundError
 * @extends NotFoundError
 * @category Plugins
 */
export class SessionAutoResumeNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Normalize any thrown value into a plugin error
 * @summary Returns the value untouched when it is already a decaf `BaseError`;
 * otherwise wraps it while preserving the message.
 * @param {unknown} error - the thrown value.
 * @param {string} message - the context message.
 * @param {string} [name="SessionAutoResumeError"] - the wrapped error name.
 * @returns {BaseError} the original or wrapped error.
 * @function asSessionAutoResumeError
 * @category Plugins
 */
export function asSessionAutoResumeError(
  error: unknown,
  message: string,
  name: string = "SessionAutoResumeError"
): BaseError {
  if (error instanceof BaseError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new SessionAutoResumeError(`${message}: ${detail}`, name);
}
