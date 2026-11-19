import {
  BaseError,
  InternalError,
  NotFoundError,
} from "@decaf-ts/db-decorators";

/**
 * @description Base error for workflow plugin failures
 * @summary Extends the decaf {@link InternalError} hierarchy so every failure
 * carries a stable name and HTTP-style code. Subclasses narrow the contract for
 * validation, lookups, delegation, and read-only denials.
 * @class WorkflowError
 * @extends InternalError
 * @category Plugins
 * @example
 * ```typescript
 * import { WorkflowError } from "@decaf-ts/harness-workflow";
 *
 * throw new WorkflowError("workflow role is invalid", "WorkflowValidationError", 400);
 * ```
 */
export class WorkflowError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "WorkflowError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Error (400) raised for an invalid workflow request
 * @summary Covers unknown roles, malformed routes, unknown agent presets, and
 * delegation arguments that violate the published contract.
 * @class WorkflowValidationError
 * @extends WorkflowError
 * @category Plugins
 */
export class WorkflowValidationError extends WorkflowError {
  constructor(msg: string | Error | unknown) {
    super(msg, "WorkflowValidationError", 400);
  }
}

/**
 * @description Error (404) raised when a requested workflow resource is missing
 * @class WorkflowNotFoundError
 * @extends NotFoundError
 * @category Plugins
 */
export class WorkflowNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Error (403) raised when a read-only session attempts a write
 * @class WorkflowReadonlyError
 * @extends WorkflowError
 * @category Plugins
 */
export class WorkflowReadonlyError extends WorkflowError {
  constructor(msg: string | Error | unknown) {
    super(msg, "WorkflowReadonlyError", 403);
  }
}

/**
 * @description Error (500) raised when a delegation or persistence step fails
 * @class WorkflowDelegationError
 * @extends WorkflowError
 * @category Plugins
 */
export class WorkflowDelegationError extends WorkflowError {
  constructor(msg: string | Error | unknown) {
    super(msg, "WorkflowDelegationError", 500);
  }
}

/**
 * @description Normalize an unknown failure into a workflow `BaseError`
 * @summary Returns a `BaseError` unchanged; otherwise wraps the message or
 * stringified value in a {@link WorkflowError} prefixed with `message`. Use it
 * at service boundaries so no raw `Error` escapes the plugin.
 * @param {unknown} error - the caught value.
 * @param {string} message - the context prefix for a wrapped failure.
 * @param {string} [name="WorkflowError"] - the wrapper error name.
 * @returns {BaseError} the original or wrapped decaf error.
 * @function asWorkflowError
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function asWorkflowError(
  error: unknown,
  message: string,
  name: string = "WorkflowError"
): BaseError {
  if (error instanceof BaseError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new WorkflowError(`${message}: ${detail}`, name);
}
