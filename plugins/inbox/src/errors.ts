import { InternalError, NotFoundError } from "@decaf-ts/db-decorators";

/**
 * @description Base error for inbox plugin failures
 * @summary Extends the decaf `InternalError` hierarchy with a stable name and
 * HTTP-style code.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="InboxError"] - the error name.
 * @param {number} [code=500] - the status code associated with the failure.
 * @class InboxError
 * @extends InternalError
 * @category Plugins
 * @example
 * ```typescript
 * import { InboxError } from "@decaf-ts/harness-inbox";
 *
 * throw new InboxError("inbox item is invalid", "InboxValidationError", 400);
 * ```
 */
export class InboxError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "InboxError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when an inbox item cannot be found
 * @summary Extends the decaf `NotFoundError` so `for-nest` maps it to `404`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class InboxNotFoundError
 * @extends NotFoundError
 * @category Plugins
 */
export class InboxNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}
