/**
 * @module harness-browser/shared/errors
 * @description Error hierarchy of the browser plugin.
 */
import { BaseError, InternalError, NotFoundError } from "@decaf-ts/db-decorators";

/**
 * @description Base error for browser plugin failures.
 * @param {string | Error | unknown} msg - failure message or cause.
 * @param {string} [name="BrowserError"] - error name.
 * @param {number} [code=500] - HTTP-style status code.
 * @class BrowserError
 * @extends InternalError
 * @category Plugins
 */
export class BrowserError extends InternalError {
  constructor(msg: string | Error | unknown, name: string = "BrowserError", code: number = 500) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a browser settings patch or request is malformed.
 * @param {string | Error | unknown} msg - failure message or cause.
 * @class BrowserValidationError
 * @extends BrowserError
 * @category Plugins
 */
export class BrowserValidationError extends BrowserError {
  constructor(msg: string | Error | unknown) {
    super(msg, "BrowserValidationError", 422);
  }
}

/**
 * @description Raised when a navigation URL violates the browser URL policy.
 * @param {string | Error | unknown} msg - failure message or cause.
 * @param {string} [reason] - policy reason (`scheme`, `loopback`, `harness`, ...).
 * @class BrowserUrlBlockedError
 * @extends BrowserError
 * @category Plugins
 */
export class BrowserUrlBlockedError extends BrowserError {
  readonly reason: string | undefined;

  constructor(msg: string | Error | unknown, reason?: string) {
    super(msg, "BrowserUrlBlockedError", 423);
    this.reason = reason;
  }
}

/**
 * @description Raised when a requested browser session or view does not exist.
 * @param {string | Error | unknown} msg - failure message or cause.
 * @class BrowserNotFoundError
 * @extends NotFoundError
 * @category Plugins
 */
export class BrowserNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Raised when the browser capability is disabled.
 * @param {string | Error | unknown} msg - failure message or cause.
 * @class BrowserDisabledError
 * @extends BrowserError
 * @category Plugins
 */
export class BrowserDisabledError extends BrowserError {
  constructor(msg: string | Error | unknown) {
    super(msg, "BrowserDisabledError", 403);
  }
}

/**
 * @description Coerce an unknown failure into a browser {@link BaseError}.
 * @param {unknown} error - caught failure.
 * @param {string} message - leading context message.
 * @param {string} [name="BrowserError"] - wrapper name.
 * @returns {BaseError} the original or wrapped decaf error.
 * @function asBrowserError
 * @category Plugins
 */
export function asBrowserError(error: unknown, message: string, name: string = "BrowserError"): BaseError {
  if (error instanceof BaseError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new BrowserError(`${message}: ${detail}`, name);
}
