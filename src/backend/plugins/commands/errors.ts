import { HarnessError } from "../../../shared/errors";

/**
 * @description Base error for command dispatch failures.
 * @class CommandError
 * @extends HarnessError
 * @category Plugins
 */
export class CommandError extends HarnessError {
  constructor(msg: string | Error | unknown, name = "CommandError", code = 400) {
    super(msg, name, code);
  }
}

/**
 * @description Error (400) raised when a command line or request is invalid
 * @summary Covers a line that is not a slash command, oversized bounds, and
 * malformed attachment references.
 * @class CommandValidationError
 * @extends CommandError
 * @category Plugins
 */
export class CommandValidationError extends CommandError {
  constructor(msg: string | Error | unknown) {
    super(msg, "CommandValidationError", 400);
  }
}

/**
 * @description Error (404) raised when a command id is not in the catalogue.
 * @class UnknownCommandError
 * @extends CommandError
 * @category Plugins
 */
export class UnknownCommandError extends CommandError {
  constructor(msg: string | Error | unknown) {
    super(msg, "UnknownCommandError", 404);
  }
}

/**
 * @description Error (403) raised when the command's plugin is disabled.
 * @class CommandDisabledError
 * @extends CommandError
 * @category Plugins
 */
export class CommandDisabledError extends CommandError {
  constructor(msg: string | Error | unknown) {
    super(msg, "CommandDisabledError", 403);
  }
}

/**
 * @description Error (409) raised when a command has no executable handler.
 * @class CommandUnavailableError
 * @extends CommandError
 * @category Plugins
 */
export class CommandUnavailableError extends CommandError {
  constructor(msg: string | Error | unknown) {
    super(msg, "CommandUnavailableError", 409);
  }
}

/**
 * @description Error (504) raised when a command exceeds its time bound.
 * @class CommandTimeoutError
 * @extends CommandError
 * @category Plugins
 */
export class CommandTimeoutError extends CommandError {
  constructor(msg: string | Error | unknown) {
    super(msg, "CommandTimeoutError", 504);
  }
}

/**
 * @description Error (500) raised when a command handler throws.
 * @class CommandExecutionError
 * @extends CommandError
 * @category Plugins
 */
export class CommandExecutionError extends CommandError {
  constructor(msg: string | Error | unknown) {
    super(msg, "CommandExecutionError", 500);
  }
}
