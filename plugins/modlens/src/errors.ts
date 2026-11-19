import { BaseError, InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Base error for modlens plugin failures
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries
 * a name and an HTTP-style code. All other modlens errors narrow this
 * contract, and adapters can map the code without matching message text.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="ModlensError"] - the error name.
 * @param {number} [code=500] - the status code associated with the failure.
 * @class ModlensError
 * @extends InternalError
 * @category Plugins
 * @memberOf module:harness-modlens
 * @example
 * ```typescript
 * import { ModlensError } from "@decaf-ts/harness-modlens";
 *
 * throw new ModlensError("modlens plugin failure", "ModlensError", 500);
 * ```
 */
export class ModlensError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "ModlensError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when an analysis request is malformed
 * @summary Carries status code `400`; thrown before any image read or
 * provider call, including empty inputs and unsupported attachment ids.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class ModlensValidationError
 * @extends ModlensError
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export class ModlensValidationError extends ModlensError {
  constructor(msg: string | Error | unknown) {
    super(msg, "ModlensValidationError", 400);
  }
}

/**
 * @description Raised when the plugin or a provider is misconfigured
 * @summary Carries status code `400`; covers unknown providers, missing
 * provider keys and a chain with no available provider.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class ModlensConfigurationError
 * @extends ModlensError
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export class ModlensConfigurationError extends ModlensError {
  constructor(msg: string | Error | unknown) {
    super(msg, "ModlensConfigurationError", 400);
  }
}

/**
 * @description Raised when an image cannot be read, downloaded or validated
 * @summary Carries status code `400` by default; covers missing files,
 * oversized inputs, unsupported bytes and download failures.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="ModlensImageError"] - the error name.
 * @param {number} [code=400] - the status code associated with the failure.
 * @class ModlensImageError
 * @extends ModlensError
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export class ModlensImageError extends ModlensError {
  constructor(
    msg: string | Error | unknown,
    name: string = "ModlensImageError",
    code: number = 400
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a remote image target is private or reserved
 * @summary Extends {@link ModlensImageError} with status code `400`; thrown by
 * the SSRF guard before any blocked address is contacted.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class ModlensBlockedTargetError
 * @extends ModlensImageError
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export class ModlensBlockedTargetError extends ModlensImageError {
  constructor(msg: string | Error | unknown) {
    super(msg, "ModlensBlockedTargetError", 400);
  }
}

/**
 * @description Raised when a vision provider fails
 * @summary Carries status code `502` by default; the service aggregates one
 * failure per attempt and redacts secrets before surfacing them.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="ModlensProviderError"] - the error name.
 * @param {number} [code=502] - the status code associated with the failure.
 * @class ModlensProviderError
 * @extends ModlensError
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export class ModlensProviderError extends ModlensError {
  constructor(
    msg: string | Error | unknown,
    name: string = "ModlensProviderError",
    code: number = 502
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when the plugin is disabled by configuration
 * @summary Carries status code `403`; thrown when `MODLENS__ENABLED=false`
 * and an analysis is still requested.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class ModlensDisabledError
 * @extends ModlensError
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export class ModlensDisabledError extends ModlensError {
  constructor(msg: string | Error | unknown) {
    super(msg, "ModlensDisabledError", 403);
  }
}

/**
 * @description Coerce an unknown failure into a modlens error
 * @summary Returns an existing `BaseError` unchanged and otherwise wraps the
 * cause in a {@link ModlensError} using the supplied message and name.
 * @param {unknown} error - the caught failure.
 * @param {string} message - message prefix for a wrapped failure.
 * @param {string} [name="ModlensError"] - the error name for a wrapped failure.
 * @returns {BaseError} the original or wrapped error.
 * @function asModlensError
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function asModlensError(
  error: unknown,
  message: string,
  name: string = "ModlensError"
): BaseError {
  if (error instanceof BaseError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new ModlensError(`${message}: ${detail}`, name);
}
