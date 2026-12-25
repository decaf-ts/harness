import {
  BaseError,
  InternalError,
  NotFoundError,
} from "@decaf-ts/db-decorators";

/**
 * @description Base error for GenUI plugin failures
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries
 * a name and an HTTP-style code. Subclasses narrow the specific contract.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="GenuiError"] - the error name.
 * @param {number} [code=500] - the status code associated with the failure.
 * @class GenuiError
 * @extends InternalError
 * @category Plugins
 * @memberOf module:harness-genui
 * @example
 * ```typescript
 * import { GenuiError } from "@decaf-ts/harness-genui";
 *
 * throw new GenuiError("genui plugin failure", "GenuiError", 500);
 * ```
 */
export class GenuiError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "GenuiError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a GenUI request, spec, or action is malformed
 * @summary Carries status code `400`; used before any state is read or written.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class GenuiValidationError
 * @extends GenuiError
 * @category Plugins
 * @memberOf module:harness-genui
 * @example
 * ```typescript
 * import { GenuiValidationError } from "@decaf-ts/harness-genui";
 *
 * throw new GenuiValidationError("an action requires a session id");
 * ```
 */
export class GenuiValidationError extends GenuiError {
  constructor(msg: string | Error | unknown) {
    super(msg, "GenuiValidationError", 400);
  }
}

/**
 * @description Raised when a referenced session or asset does not exist
 * @summary Extends the decaf `NotFoundError` so `for-nest` maps it to a `404`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class GenuiNotFoundError
 * @extends NotFoundError
 * @category Plugins
 * @memberOf module:harness-genui
 * @example
 * ```typescript
 * import { GenuiNotFoundError } from "@decaf-ts/harness-genui";
 *
 * throw new GenuiNotFoundError("unknown genui asset");
 * ```
 */
export class GenuiNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Raised when a GenUI capability is disabled by configuration
 * @summary Carries status code `403`; thrown when the plugin is booted but the
 * requested surface is turned off.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class GenuiDisabledError
 * @extends GenuiError
 * @category Plugins
 * @memberOf module:harness-genui
 * @example
 * ```typescript
 * import { GenuiDisabledError } from "@decaf-ts/harness-genui";
 *
 * throw new GenuiDisabledError("genui actions are disabled");
 * ```
 */
export class GenuiDisabledError extends GenuiError {
  constructor(msg: string | Error | unknown) {
    super(msg, "GenuiDisabledError", 403);
  }
}

/**
 * @description Raised when an engine download fails, with its reason code
 * @summary Lets the job report `integrity`, `network`, `too-large`, `timeout` or `failed`.
 * @param {string} reason - short failure code.
 * @param {string} message - description for logs.
 * @class GenuiEngineFailure
 * @extends GenuiError
 * @category Plugins
 * @memberOf module:harness-genui
 */
export class GenuiEngineFailure extends GenuiError {
  constructor(
    readonly reason: "integrity" | "network" | "too-large" | "timeout" | "failed",
    message: string
  ) {
    super(message, "GenuiEngineFailure", 500);
  }
}

/**
 * @description Guard carrier for a failed GenUI validation
 * @summary Typed alias kept so callers can distinguish a guard verdict from a
 * transport failure without matching message text.
 * @const GenuiGuardError
 * @category Plugins
 * @memberOf module:harness-genui
 */
export { BaseError as GenuiGuardError };
