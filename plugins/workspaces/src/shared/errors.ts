/**
 * @module harness-workspaces/shared/errors
 * @description Errors of the workspaces plugin.
 */
import { InternalError } from "@decaf-ts/db-decorators";

/**
 * @description Raised (400) for an invalid settings value; the message starts with the field
 * @class WorkspaceSettingsValidationError
 * @extends InternalError
 * @category Plugins
 */
export class WorkspaceSettingsValidationError extends InternalError {
  constructor(msg: string) {
    super(msg, "WorkspaceSettingsValidationError", 400);
  }
}
