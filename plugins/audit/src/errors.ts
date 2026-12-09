import { InternalError, NotFoundError } from "@decaf-ts/db-decorators";

/**
 * @description Base error for audit plugin failures
 * @summary Extends the decaf `InternalError` hierarchy with a stable name and
 * HTTP-style code.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="AuditError"] - the error name.
 * @param {number} [code=500] - the status code associated with the failure.
 * @class AuditError
 * @extends InternalError
 * @category Plugins
 * @example
 * ```typescript
 * import { AuditError } from "@decaf-ts/harness-audit";
 *
 * throw new AuditError("audit entry is invalid", "AuditValidationError", 400);
 * ```
 */
export class AuditError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "AuditError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when an audit entry cannot be found
 * @summary Extends the decaf `NotFoundError` so `for-nest` maps it to `404`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class AuditNotFoundError
 * @extends NotFoundError
 * @category Plugins
 */
export class AuditNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}
