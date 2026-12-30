/**
 * @module harness-open-in-app/shared/errors
 * @description Error hierarchy of the open-in-app plugin.
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries
 * a stable name and HTTP status code.
 */
import { InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Base error of the open-in-app plugin
 * @class OpenInAppError
 * @extends InternalError
 * @category Plugins
 */
export class OpenInAppError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "OpenInAppError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised (400) for a malformed launch request or unknown app id
 * @class OpenInAppValidationError
 * @extends OpenInAppError
 * @category Plugins
 */
export class OpenInAppValidationError extends OpenInAppError {
  constructor(msg: string | Error | unknown) {
    super(msg, "OpenInAppValidationError", 400);
  }
}

/**
 * @description Raised (403) when a launch request is not from the local machine
 * @class OpenInAppForbiddenError
 * @extends OpenInAppError
 * @category Plugins
 */
export class OpenInAppForbiddenError extends OpenInAppError {
  constructor(msg: string | Error | unknown) {
    super(msg, "OpenInAppForbiddenError", 403);
  }
}

/**
 * @description Raised (404) for an unknown app id, unknown workspace or absent icon
 * @class OpenInAppNotFoundError
 * @extends OpenInAppError
 * @category Plugins
 */
export class OpenInAppNotFoundError extends OpenInAppError {
  constructor(msg: string | Error | unknown) {
    super(msg, "OpenInAppNotFoundError", 404);
  }
}

/**
 * @description Raised (502) when the launcher fails or the workspace folder is gone
 * @class OpenInAppLaunchError
 * @extends OpenInAppError
 * @category Plugins
 */
export class OpenInAppLaunchError extends OpenInAppError {
  constructor(msg: string | Error | unknown) {
    super(msg, "OpenInAppLaunchError", 502);
  }
}
