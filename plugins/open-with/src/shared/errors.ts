/**
 * @module harness-open-with/shared/errors
 * @description Error hierarchy of the open-with plugin.
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries
 * a stable name and HTTP status code.
 */
import { InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Base error of the open-with plugin
 * @class OpenWithError
 * @extends InternalError
 * @category Plugins
 */
export class OpenWithError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "OpenWithError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised (400) for a malformed launch request or unknown app id
 * @class OpenWithValidationError
 * @extends OpenWithError
 * @category Plugins
 */
export class OpenWithValidationError extends OpenWithError {
  constructor(msg: string | Error | unknown) {
    super(msg, "OpenWithValidationError", 400);
  }
}

/**
 * @description Raised (403) when a launch request is not from the local machine
 * @class OpenWithForbiddenError
 * @extends OpenWithError
 * @category Plugins
 */
export class OpenWithForbiddenError extends OpenWithError {
  constructor(msg: string | Error | unknown) {
    super(msg, "OpenWithForbiddenError", 403);
  }
}

/**
 * @description Raised (404) for an unknown app id, unknown workspace or absent icon
 * @class OpenWithNotFoundError
 * @extends OpenWithError
 * @category Plugins
 */
export class OpenWithNotFoundError extends OpenWithError {
  constructor(msg: string | Error | unknown) {
    super(msg, "OpenWithNotFoundError", 404);
  }
}

/**
 * @description Raised (502) when the launcher fails or the workspace folder is gone
 * @class OpenWithLaunchError
 * @extends OpenWithError
 * @category Plugins
 */
export class OpenWithLaunchError extends OpenWithError {
  constructor(msg: string | Error | unknown) {
    super(msg, "OpenWithLaunchError", 502);
  }
}
