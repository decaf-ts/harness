import { BadRequestError, InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Stable machine code returned for a rejected with-ai key.
 * @summary The controller surfaces this code in the `400` body so the UI can
 * distinguish a wrong key from a malformed request without inspecting the
 * decaf error envelope.
 * @type {string}
 * @const CREATOR_WRONG_KEY_CODE
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_WRONG_KEY_CODE = "WRONG_KEY";

/**
 * @description Stable machine code returned when unlock attempts are throttled.
 * @summary The controller surfaces this code in the `429` body after too many
 * failed attempts inside the rate-limit window.
 * @type {string}
 * @const CREATOR_RATE_LIMITED_CODE
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CREATOR_RATE_LIMITED_CODE = "RATE_LIMITED";

/**
 * @description Raised when the supplied with-ai key cannot decrypt the payload.
 * @summary Extends the decaf {@link BadRequestError} so it maps to HTTP `400`.
 * The message is deliberately fixed and never contains the key or the
 * underlying cryptographic failure. Previous unlock state is preserved by the
 * caller; no partial provider is registered.
 * @param {string} [msg] - fixed, non-secret message.
 * @class CreatorUnlockError
 * @extends BadRequestError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class CreatorUnlockError extends BadRequestError {
  constructor(msg = "The with-ai key is invalid") {
    super(msg, CREATOR_WRONG_KEY_CODE, 400);
    Object.defineProperty(this, "name", {
      value: CREATOR_WRONG_KEY_CODE,
      configurable: true,
    });
  }
}

/**
 * @description Raised when unlock attempts exceed the rate-limit window.
 * @summary Extends the decaf {@link InternalError} with HTTP `429` and records
 * the exact wait before another attempt is accepted.
 * @param {number} retryAfterMs - milliseconds until the next attempt is allowed.
 * @class CreatorRateLimitError
 * @extends InternalError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class CreatorRateLimitError extends InternalError {
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super(
      "Too many invalid with-ai key attempts; try again shortly",
      CREATOR_RATE_LIMITED_CODE,
      429
    );
    this.retryAfterMs = retryAfterMs;
    Object.defineProperty(this, "name", {
      value: CREATOR_RATE_LIMITED_CODE,
      configurable: true,
    });
  }
}
