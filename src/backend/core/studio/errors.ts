import { HarnessError } from "../../../shared/errors";

/**
 * @description Base error for agent Studio operations.
 * @summary Defaults to HTTP 400 and the `StudioError` name; specialised
 * subclasses set the appropriate status code.
 * @class StudioError
 * @extends HarnessError
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export class StudioError extends HarnessError {
  constructor(msg: string | Error | unknown, code = 400) {
    super(msg, "StudioError", code);
  }
}

/**
 * @description Raised when an agent profile id cannot be found.
 * @class AgentProfileNotFoundError
 * @extends StudioError
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export class AgentProfileNotFoundError extends StudioError {
  constructor(msg: string | Error | unknown) {
    super(msg, 404);
  }
}

/**
 * @description Raised when the instructions folder of an agent cannot be read
 * @summary The text names the agent and the file it needed, never a path of the
 * computer. Status is 400.
 * @class AgentProfileError
 * @extends StudioError
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export class AgentProfileError extends StudioError {
  constructor(msg: string | Error | unknown) {
    super(msg, 400);
  }
}

/**
 * @description Raised when a published agent profile revision cannot be found.
 * @class AgentProfileVersionNotFoundError
 * @extends StudioError
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export class AgentProfileVersionNotFoundError extends StudioError {
  constructor(msg: string | Error | unknown) {
    super(msg, 404);
  }
}

/**
 * @description Raised when an agent profile is not publishable.
 * @summary Carries the blocking `issues`; status is 422.
 * @class AgentProfileValidationError
 * @extends StudioError
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export class AgentProfileValidationError extends StudioError {
  readonly issues: Array<{ code: string; message: string }>;

  constructor(
    msg: string | Error | unknown,
    issues: Array<{ code: string; message: string }> = []
  ) {
    super(msg, 422);
    this.issues = issues;
  }
}

/**
 * @description Raised when an agent profile operation conflicts with its current state.
 * @summary Used when publishing without changes (`409`) and when deleting an agent that
 * a team still uses (`409`); the message names the reason.
 * @class AgentProfileConflictError
 * @extends StudioError
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export class AgentProfileConflictError extends StudioError {
  constructor(msg: string | Error | unknown) {
    super(msg, 409);
  }
}

/**
 * @description Raised when a turn no person asked for starts on a paused agent
 * @summary Status is 409; the message is the pause text of the agent
 * (`<name> is paused`, with the reason when there is one).
 * @class AgentPausedError
 * @extends StudioError
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export class AgentPausedError extends StudioError {
  constructor(msg: string | Error | unknown) {
    super(msg, 409);
  }
}
