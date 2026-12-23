import { HarnessError } from "../../../shared/errors";

/**
 * @description Base error for workflow operations.
 * @summary Defaults to HTTP 400 and the `WorkflowError` name; specialised
 * subclasses set the appropriate status code.
 * @class WorkflowError
 * @extends HarnessError
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export class WorkflowError extends HarnessError {
  constructor(msg: string | Error | unknown, code = 400) {
    super(msg, "WorkflowError", code);
  }
}

/**
 * @description Raised when a workflow id cannot be found.
 * @class WorkflowNotFoundError
 * @extends WorkflowError
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export class WorkflowNotFoundError extends WorkflowError {
  constructor(msg: string | Error | unknown) {
    super(msg, 404);
  }
}

/**
 * @description Raised when a published workflow revision cannot be found.
 * @class WorkflowVersionNotFoundError
 * @extends WorkflowError
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export class WorkflowVersionNotFoundError extends WorkflowError {
  constructor(msg: string | Error | unknown) {
    super(msg, 404);
  }
}

/**
 * @description Raised when a workflow run id cannot be found.
 * @class WorkflowRunNotFoundError
 * @extends WorkflowError
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export class WorkflowRunNotFoundError extends WorkflowError {
  constructor(msg: string | Error | unknown) {
    super(msg, 404);
  }
}

/**
 * @description Raised when a workflow document fails structural validation.
 * @summary Carries the validation `issues` so callers can surface them; status
 * is 422.
 * @class WorkflowValidationError
 * @extends WorkflowError
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export class WorkflowValidationError extends WorkflowError {
  readonly issues: Array<{ code: string; message: string; nodeId?: string }>;

  constructor(
    msg: string | Error | unknown,
    issues: Array<{ code: string; message: string; nodeId?: string }> = []
  ) {
    super(msg, 422);
    this.issues = issues;
  }
}

/**
 * @description Raised when a run cannot proceed (for example a block needs an
 * LLM or canned response but has neither). Status is 409.
 * @class WorkflowRunError
 * @extends WorkflowError
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export class WorkflowRunError extends WorkflowError {
  constructor(msg: string | Error | unknown) {
    super(msg, 409);
  }
}

/**
 * @description Raised when a human gate decision blocks the run. Status is 409.
 * @class WorkflowGateError
 * @extends WorkflowError
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export class WorkflowGateError extends WorkflowError {
  constructor(msg: string | Error | unknown) {
    super(msg, 409);
  }
}
