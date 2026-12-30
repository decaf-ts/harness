/**
 * @module harness-remote/shared/errors
 * @description Errors of the remote control plugin.
 */
import { InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Base error of the remote control plugin
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="RemoteError"] - the error name.
 * @param {number} [code=500] - the HTTP status code.
 * @class RemoteError
 * @category Plugins
 */
export class RemoteError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "RemoteError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a request to enter is over the limit (429)
 * @param {string} msg - the reason.
 * @class RemoteLimitError
 * @extends RemoteError
 * @category Plugins
 */
export class RemoteLimitError extends RemoteError {
  constructor(msg: string) {
    super(msg, "RemoteLimitError", 429);
  }
}

/**
 * @description Raised when a route or a name of the remote plugin is not valid (400)
 * @param {string} msg - the reason.
 * @class RemoteValidationError
 * @extends RemoteError
 * @category Plugins
 */
export class RemoteValidationError extends RemoteError {
  constructor(msg: string) {
    super(msg, "RemoteValidationError", 400);
  }
}

/**
 * @description Raised when an entry code or PIN is not valid (401)
 * @param {string} msg - the reason.
 * @class RemoteUnauthorizedError
 * @extends RemoteError
 * @category Plugins
 */
export class RemoteUnauthorizedError extends RemoteError {
  constructor(msg: string = "The entry code or PIN is not valid") {
    super(msg, "RemoteUnauthorizedError", 401);
  }
}

/**
 * @description Raised when the entry PIN is required to make a code of entry (401)
 * @param {string} msg - the reason.
 * @class RemoteEntryPinRequiredError
 * @extends RemoteError
 * @category Plugins
 */
export class RemoteEntryPinRequiredError extends RemoteError {
  constructor(msg: string = "The entry PIN is required") {
    super(msg, "RemoteEntryPinRequiredError", 401);
  }
}

/**
 * @description Raised when a remote action conflicts with the current state (409)
 * @param {string} msg - the reason.
 * @class RemoteConflictError
 * @extends RemoteError
 * @category Plugins
 */
export class RemoteConflictError extends RemoteError {
  constructor(msg: string) {
    super(msg, "RemoteConflictError", 409);
  }
}
