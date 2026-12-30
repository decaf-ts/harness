import { HarnessError } from "../../../shared/errors";

/**
 * @description Base error for task/board/graph failures.
 * @summary Carries the HTTP status through {@link HarnessError} instead of
 * throwing raw `Error` instances, per the decaf error hierarchy rule.
 * @class TaskError
 * @extends HarnessError
 */
export class TaskError extends HarnessError {
  constructor(msg: string | Error | unknown, code = 400) {
    super(msg, "TaskError", code);
  }
}

/**
 * @description Error raised when a task id cannot be located.
 * @class TaskNotFoundError
 * @extends TaskError
 */
export class TaskNotFoundError extends TaskError {
  constructor(msg: string | Error | unknown) {
    super(msg, 404);
  }
}

/**
 * @description Error raised when a task status transition is not allowed.
 * @class TaskTransitionError
 * @extends TaskError
 */
export class TaskTransitionError extends TaskError {
  constructor(msg: string | Error | unknown) {
    super(msg, 409);
  }
}

/**
 * @description Error raised when a set of task dependencies would form a cycle.
 * @class TaskCycleError
 * @extends TaskError
 */
export class TaskCycleError extends TaskError {
  constructor(msg: string | Error | unknown) {
    super(msg, 422);
  }
}

/**
 * @description Error raised for a malformed task routing request.
 * @class TaskRoutingError
 * @extends TaskError
 */
export class TaskRoutingError extends TaskError {
  constructor(msg: string | Error | unknown) {
    super(msg, 400);
  }
}

/**
 * @description Error raised when a routing reference cannot be resolved.
 * @summary A route that names an unknown agent profile, workflow, or session is
 * rejected before anything is persisted, so a task never carries a dangling
 * ref.
 * @class TaskRouteReferenceError
 * @extends TaskError
 */
export class TaskRouteReferenceError extends TaskError {
  constructor(msg: string | Error | unknown) {
    super(msg, 422);
  }
}

/**
 * @description Error raised for malformed board-source intake and invalid
 * board-source settings (missing or unknown source, bad fields, or a failed
 * test). The default `code` is 400; callers pass another HTTP status when
 * needed, such as 404 for an unknown source.
 * @class BoardSourceError
 * @extends TaskError
 */
export class BoardSourceError extends TaskError {
  constructor(msg: string | Error | unknown, code = 400) {
    super(msg, code);
  }
}
