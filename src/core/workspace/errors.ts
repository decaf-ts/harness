import { HarnessError } from "../errors";

export type WorkspaceErrorReason =
  | "WORKSPACE_INVALID_PATH"
  | "WORKSPACE_NOT_DIRECTORY"
  | "WORKSPACE_NOT_FOUND"
  /**
   * The canonical workspace path is outside every configured allowed root
   * (403). See {@link WorkspaceRegistryConfig.allowedRoots}.
   */
  | "WORKSPACE_PATH_NOT_ALLOWED"
  /**
   * The canonical workspace path is a protected system or secret location
   * (403) such as a filesystem root, the home directory itself, or a known
   * credential subtree.
   */
  | "WORKSPACE_FORBIDDEN_ROOT"
  | "WORKSPACE_INVALID_TITLE"
  | "WORKSPACE_NAME_CONFLICT"
  | "WORKSPACE_ORDER_INVALID"
  | "WORKSPACE_MOVE_INVALID"
  | "WORKSPACE_SESSION_UNKNOWN"
  | "WORKSPACE_SESSION_ARCHIVED"
  | "PICKER_INVALID_PATH"
  | "PICKER_UNREADABLE"
  | "PICKER_NOT_DIRECTORY"
  | "PICKER_INVALID_NAME"
  | "PICKER_EXISTS"
  | "PICKER_CREATE_FAILED";

const STATUS: Record<WorkspaceErrorReason, number> = {
  WORKSPACE_INVALID_PATH: 400,
  WORKSPACE_NOT_DIRECTORY: 400,
  WORKSPACE_NOT_FOUND: 404,
  WORKSPACE_PATH_NOT_ALLOWED: 403,
  WORKSPACE_FORBIDDEN_ROOT: 403,
  WORKSPACE_INVALID_TITLE: 400,
  WORKSPACE_NAME_CONFLICT: 409,
  WORKSPACE_ORDER_INVALID: 404,
  WORKSPACE_MOVE_INVALID: 400,
  WORKSPACE_SESSION_UNKNOWN: 404,
  WORKSPACE_SESSION_ARCHIVED: 409,
  PICKER_INVALID_PATH: 400,
  PICKER_UNREADABLE: 403,
  PICKER_NOT_DIRECTORY: 400,
  PICKER_INVALID_NAME: 400,
  PICKER_EXISTS: 409,
  PICKER_CREATE_FAILED: 500,
};

export class WorkspaceError extends HarnessError {
  readonly reason: WorkspaceErrorReason;

  constructor(reason: WorkspaceErrorReason, message: string) {
    super(message, "WorkspaceError", STATUS[reason]);
    this.reason = reason;
  }
}
