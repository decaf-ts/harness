import {
  BaseError,
  InternalError,
  NotFoundError,
} from "@decaf-ts/db-decorators";

/**
 * @description Base error for memory plugin failures
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries
 * a name and an HTTP-style code. All other memory errors narrow this contract,
 * and `for-nest` can map the code without matching message text.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="MemoryError"] - the error name.
 * @param {number} [code=500] - the status code associated with the failure.
 * @class MemoryError
 * @extends InternalError
 * @category Plugins
 * @example
 * ```typescript
 * import { MemoryError } from "@decaf-ts/harness-memory";
 *
 * throw new MemoryError("memory plugin failure", "MemoryError", 500);
 * ```
 */
export class MemoryError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "MemoryError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a memory request or entry is malformed
 * @summary Carries status code `400`; thrown before any state is read or
 * written, including unknown layers, invalid targets, and oversized entries.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class MemoryValidationError
 * @extends MemoryError
 * @category Plugins
 * @example
 * ```typescript
 * import { MemoryValidationError } from "@decaf-ts/harness-memory";
 *
 * throw new MemoryValidationError("content must be a string");
 * ```
 */
export class MemoryValidationError extends MemoryError {
  constructor(msg: string | Error | unknown) {
    super(msg, "MemoryValidationError", 400);
  }
}

/**
 * @description Raised when a referenced memory record or View does not exist
 * @summary Extends the decaf `NotFoundError` so `for-nest` maps it to a `404`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class MemoryNotFoundError
 * @extends NotFoundError
 * @category Plugins
 * @example
 * ```typescript
 * import { MemoryNotFoundError } from "@decaf-ts/harness-memory";
 *
 * throw new MemoryNotFoundError('Unknown memory record "abc"');
 * ```
 */
export class MemoryNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Raised when a memory capability is disabled by configuration
 * @summary Carries status code `403`; thrown when the plugin is booted but the
 * requested surface is turned off.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class MemoryDisabledError
 * @extends MemoryError
 * @category Plugins
 * @example
 * ```typescript
 * import { MemoryDisabledError } from "@decaf-ts/harness-memory";
 *
 * throw new MemoryDisabledError("memory writes are disabled");
 * ```
 */
export class MemoryDisabledError extends MemoryError {
  constructor(msg: string | Error | unknown) {
    super(msg, "MemoryDisabledError", 403);
  }
}

/**
 * @description Raised when a memory operation conflicts with current state
 * @summary Carries status code `409`; used for duplicate provider or strategy
 * registration and for revisions that moved during View composition.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class MemoryConflictError
 * @extends MemoryError
 * @category Plugins
 * @example
 * ```typescript
 * import { MemoryConflictError } from "@decaf-ts/harness-memory";
 *
 * throw new MemoryConflictError('Memory provider "mnemon-native" is already registered');
 * ```
 */
export class MemoryConflictError extends MemoryError {
  constructor(msg: string | Error | unknown) {
    super(msg, "MemoryConflictError", 409);
  }
}

/**
 * @description Raised when a skill-evolution operation is disabled
 * @summary Carries status code `403`; thrown by the lifecycle service when
 * `memory.skills.evolution` is off, so the rename and merge surface stays closed
 * by configuration rather than by a missing route.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class MemorySkillEvolutionError
 * @extends MemoryError
 * @category Plugins
 * @example
 * ```typescript
 * import { MemorySkillEvolutionError } from "@decaf-ts/harness-memory";
 *
 * throw new MemorySkillEvolutionError("Memory skill evolution is disabled by configuration");
 * ```
 */
export class MemorySkillEvolutionError extends MemoryError {
  constructor(msg: string | Error | unknown) {
    super(msg, "MemorySkillEvolutionError", 403);
  }
}

/**
 * @description Raised when a preview confirmation is missing or stale
 * @summary Carries status code `409`. A rename or merge requires the token
 * returned by its preview (or `confirmed: true`); a token that no longer matches
 * the current state means the skill changed between preview and commit.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class MemorySkillConfirmationError
 * @extends MemoryError
 * @category Plugins
 * @example
 * ```typescript
 * import { MemorySkillConfirmationError } from "@decaf-ts/harness-memory";
 *
 * throw new MemorySkillConfirmationError("The skill changed since the preview; preview again before confirming");
 * ```
 */
export class MemorySkillConfirmationError extends MemoryError {
  constructor(msg: string | Error | unknown) {
    super(msg, "MemorySkillConfirmationError", 409);
  }
}

/**
 * @description Wrap an arbitrary failure in a memory `BaseError`
 * @summary Returns memory-aware errors unchanged and wraps anything else in a
 * {@link MemoryError}, preserving the original message as detail. Use it at
 * boundaries where a non-decaf error could otherwise escape.
 * @param {unknown} error - the caught failure.
 * @param {string} message - the wrapper message; the original detail is appended.
 * @param {string} [name="MemoryError"] - the error name for the wrapper.
 * @returns {BaseError} the original `BaseError` or a new {@link MemoryError}.
 * @function asMemoryError
 * @category Plugins
 * @memberOf module:harness-memory
 * @example
 * ```typescript
 * import { asMemoryError } from "@decaf-ts/harness-memory";
 *
 * const error = asMemoryError(new Error("disk full"), "Failed to read memory");
 * ```
 */
export function asMemoryError(
  error: unknown,
  message: string,
  name: string = "MemoryError"
): BaseError {
  if (error instanceof BaseError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new MemoryError(`${message}: ${detail}`, name);
}
