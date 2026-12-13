import {
  BadRequestError,
  BaseError,
  InternalError,
  NotFoundError,
} from "@decaf-ts/db-decorators";

/**
 * @description Base error for rewind failures
 * @summary Extends the decaf `InternalError` so every rewind failure is a
 * `BaseError` with a stable name and HTTP code, never a raw `Error`.
 * @class RewindError
 * @category Plugins
 */
export class RewindError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "RewindError",
    code: number = 500
  ) {
    super(msg, name, code);
    this.name = name;
  }
}

/**
 * @description Error for a malformed rewind request
 * @summary Maps to HTTP `400`; the controller surfaces it as a validation
 * failure instead of a server error.
 * @class RewindValidationError
 * @category Plugins
 */
export class RewindValidationError extends BadRequestError {
  constructor(msg: string | Error | unknown) {
    super(msg, "RewindValidationError", 400);
    this.name = "RewindValidationError";
  }
}

/**
 * @description Error for a session that cannot be found
 * @summary Maps to HTTP `404` through the decaf `NotFoundError`.
 * @class RewindNotFoundError
 * @category Plugins
 */
export class RewindNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
    this.name = "RewindNotFoundError";
  }
}

/**
 * @description Error when a different rewind is already running on the session
 * @summary Maps to HTTP `409`; a matching in-flight request is joined instead
 * of raising this error.
 * @class RewindInFlightError
 * @category Plugins
 */
export class RewindInFlightError extends RewindError {
  constructor(msg: string | Error | unknown) {
    super(msg, "RewindInFlightError", 409);
  }
}

/**
 * @description Error when the session has no completed-turn boundary to rewind to
 * @summary Maps to HTTP `409` and carries the `RewindForkUnavailableError`
 * name, matching the core fork rule for a message in the first turn, outside
 * every turn, or before a completed turn.
 * @class RewindUnavailableError
 * @category Plugins
 */
export class RewindUnavailableError extends RewindError {
  constructor(msg: string | Error | unknown) {
    super(msg, "RewindForkUnavailableError", 409);
  }
}

/**
 * @description Normalize an unknown failure into a rewind `BaseError`
 * @summary An existing `BaseError` passes through unchanged; anything else is
 * wrapped in a {@link RewindError} with the supplied message prefix and name.
 * @param {unknown} error - the caught failure.
 * @param {string} message - the message prefix used when wrapping.
 * @param {string} [name] - the wrapped error name; defaults to `RewindError`.
 * @return {BaseError} the original or wrapped `BaseError`.
 * @function asRewindError
 * @category Plugins
 */
export function asRewindError(
  error: unknown,
  message: string,
  name: string = "RewindError"
): BaseError {
  if (error instanceof BaseError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new RewindError(`${message}: ${detail}`, name);
}
