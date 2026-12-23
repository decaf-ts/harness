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

/**
 * @description A missing or wrong confirmation PIN (401), or too many wrong ones (429)
 * @class WorkspaceApprovalPinError
 * @extends InternalError
 * @category Plugins
 */
export class WorkspaceApprovalPinError extends InternalError {
  constructor(msg: string, code: 401 | 429 = 401) {
    super(msg, "WorkspaceApprovalPinError", code);
  }
}
