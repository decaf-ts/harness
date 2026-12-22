/**
 * @module harness-settings/shared/errors
 * @description Errors of the settings plugin.
 */
import { InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Raised (400) for an invalid settings value; the message starts with the field
 * @class GeneralSettingsValidationError
 * @extends InternalError
 * @category Plugins
 */
export class GeneralSettingsValidationError extends InternalError {
  constructor(msg: string) {
    super(msg, "GeneralSettingsValidationError", 400);
  }
}
