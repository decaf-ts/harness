import { HarnessError } from "../../../shared/errors";

/**
 * @description Base error for eval-domain failures.
 * @summary Carries an HTTP status through {@link HarnessError}; eval services
 * never throw raw `Error` instances.
 * @class EvalError
 * @extends HarnessError
 * @category Evals
 */
export class EvalError extends HarnessError {
  constructor(msg: string | Error | unknown, code = 400) {
    super(msg, "EvalError", code);
  }
}

/**
 * @description Error raised when an eval suite, case, or run cannot be found.
 * @class EvalNotFoundError
 * @extends EvalError
 * @category Evals
 */
export class EvalNotFoundError extends EvalError {
  constructor(msg: string | Error | unknown) {
    super(msg, 404);
  }
}

/**
 * @description Error raised when an eval request is structurally invalid.
 * @class EvalValidationError
 * @extends EvalError
 * @category Evals
 */
export class EvalValidationError extends EvalError {
  constructor(msg: string | Error | unknown) {
    super(msg, 422);
  }
}
