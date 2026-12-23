import { HarnessError } from "../../../shared/errors";

/**
 * @description Base error for agent hierarchy operations.
 * @summary Defaults to HTTP 400 and the `HierarchyError` name; specialised
 * subclasses set the appropriate status code.
 * @class HierarchyError
 * @extends HarnessError
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export class HierarchyError extends HarnessError {
  /**
   * @description Build a hierarchy error.
   * @param {string|Error|unknown} msg - the message or wrapped error.
   * @param {number} [code] - the HTTP status code; defaults to 400.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  constructor(msg: string | Error | unknown, code = 400) {
    super(msg, "HierarchyError", code);
  }
}

/**
 * @description Raised when a hierarchy or hierarchy node id cannot be found.
 * @class HierarchyNotFoundError
 * @extends HierarchyError
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export class HierarchyNotFoundError extends HierarchyError {
  /**
   * @description Build a not-found hierarchy error (HTTP 404).
   * @param {string|Error|unknown} msg - the message or wrapped error.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  constructor(msg: string | Error | unknown) {
    super(msg, 404);
  }
}

/**
 * @description Raised when a hierarchy mutation would break a structural
 * invariant (cycle, orphan, duplicate agent, depth/node overrun, missing
 * profile, or cross-hierarchy parent).
 * @summary Carries the blocking `issues`; status is 422.
 * @class HierarchyValidationError
 * @extends HierarchyError
 * @category Hierarchy
 * @memberOf module:harness/core/hierarchy
 */
export class HierarchyValidationError extends HierarchyError {
  readonly issues: Array<{ code: string; message: string }>;

  /**
   * @description Build a validation hierarchy error (HTTP 422).
   * @param {string|Error|unknown} msg - the summary message or wrapped error.
   * @param {Array<object>} [issues] - the blocking
   * validation issues, each tagged with a machine-readable `code`.
   * @category Hierarchy
   * @memberOf module:harness/core/hierarchy
   */
  constructor(
    msg: string | Error | unknown,
    issues: Array<{ code: string; message: string }> = []
  ) {
    super(msg, 422);
    this.issues = issues;
  }
}
