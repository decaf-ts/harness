import { InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Base error for slack plugin failures
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries a name and an
 * HTTP-style code. Use it directly for generic failures or subclass it for a specific contract.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="SlackError"] - the error name.
 * @param {number} [code=500] - the status code associated with the failure.
 * @class SlackError
 * @extends InternalError
 * @category Plugins
 * @example
 * ```typescript
 * import { SlackError } from "@decaf-ts/harness-slack";
 *
 * throw new SlackError("the channel refused the message", "SlackValidationError", 400);
 * ```
 */
export class SlackError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "SlackError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}
