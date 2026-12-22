import {
  BaseError,
  InternalError,
  NotFoundError,
} from "@decaf-ts/db-decorators";

/**
 * @description Base error for files plugin failures
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries
 * a name and HTTP-style code. Use it directly for generic failures or subclass
 * it for a specific contract.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="FilesError"] - the error name.
 * @param {number} [code=500] - the status code associated with the failure.
 * @class FilesError
 * @extends InternalError
 * @category Plugins
 * @example
 * ```typescript
 * import { FilesError } from "@decaf-ts/harness-files";
 *
 * throw new FilesError("files plugin failure", "FilesError", 500);
 * ```
 */
export class FilesError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "FilesError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised when a files request or setting is malformed
 * @summary Carries status code `400`; used by the settings service and the
 * controller before any state is read or written.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesValidationError
 * @extends FilesError
 * @category Plugins
 * @example
 * ```typescript
 * import { FilesValidationError } from "@decaf-ts/harness-files";
 *
 * throw new FilesValidationError("enabled must be a boolean");
 * ```
 */
export class FilesValidationError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "FilesValidationError", 400);
  }
}

/**
 * @description Raised when a requested session or resource does not exist
 * @summary Extends the decaf `NotFoundError` so `for-nest` maps it to a `404`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesNotFoundError
 * @extends NotFoundError
 * @category Plugins
 * @example
 * ```typescript
 * import { FilesNotFoundError } from "@decaf-ts/harness-files";
 *
 * throw new FilesNotFoundError('Unknown session "session-1"');
 * ```
 */
export class FilesNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Raised when a files capability is disabled
 * @summary Carries status code `403`; thrown when search or mentions are
 * turned off by configuration or settings.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesDisabledError
 * @extends FilesError
 * @category Plugins
 * @example
 * ```typescript
 * import { FilesDisabledError } from "@decaf-ts/harness-files";
 *
 * throw new FilesDisabledError("at-file search is disabled");
 * ```
 */
export class FilesDisabledError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "FilesDisabledError", 403);
  }
}

/**
 * @description Raised when a workspace walk or lookup fails
 * @summary Carries status code `500`; wraps filesystem failures from
 * {@link indexWorkspace}.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesSearchError
 * @extends FilesError
 * @category Plugins
 * @example
 * ```typescript
 * import { FilesSearchError } from "@decaf-ts/harness-files";
 *
 * throw new FilesSearchError('at-file: cannot list "/workspace"');
 * ```
 */
export class FilesSearchError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "FilesSearchError", 500);
  }
}

/**
 * @description Raised when a workspace files request targets a path that escapes the workspace
 * @summary Carries status code `403`; used by the change stream and download
 * routes when a directory or file resolves outside the workspace root.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesForbiddenError
 * @extends FilesError
 * @category Plugins
 * @example
 * ```typescript
 * import { FilesForbiddenError } from "@decaf-ts/harness-files";
 *
 * throw new FilesForbiddenError("The requested directory escapes the workspace");
 * ```
 */
export class FilesForbiddenError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "FilesForbiddenError", 403);
  }
}

/**
 * @description Raised when a download exceeds the configured size limit
 * @summary Carries status code `413`; the download route answers it when the
 * opened file is above `files.download.maxBytes`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesTooLargeError
 * @extends FilesError
 * @category Plugins
 * @example
 * ```typescript
 * import { FilesTooLargeError } from "@decaf-ts/harness-files";
 *
 * throw new FilesTooLargeError("The file exceeds the download limit");
 * ```
 */
export class FilesTooLargeError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "FilesTooLargeError", 413);
  }
}

/**
 * @description Raised when a workspace holds too many concurrent change streams
 * @summary Carries status code `429`; the change stream route answers it for a
 * ninth simultaneous stream in one workspace.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesStreamLimitError
 * @extends FilesError
 * @category Plugins
 * @example
 * ```typescript
 * import { FilesStreamLimitError } from "@decaf-ts/harness-files";
 *
 * throw new FilesStreamLimitError("Too many change streams for this workspace");
 * ```
 */
export class FilesStreamLimitError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "FilesStreamLimitError", 429);
  }
}

/**
 * @description Raised when a workspace search passes its time budget
 * @summary Carries status code `503` and the name `WorkspaceSearchTimeout`;
 * the search route answers it when the walk runs past `timeoutMs`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class WorkspaceSearchTimeoutError
 * @extends FilesError
 * @category Plugins
 * @example
 * ```typescript
 * import { WorkspaceSearchTimeoutError } from "@decaf-ts/harness-files";
 *
 * throw new WorkspaceSearchTimeoutError("Workspace file search timed out");
 * ```
 */
export class WorkspaceSearchTimeoutError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "WorkspaceSearchTimeout", 503);
  }
}

/**
 * @description Raised when a write would replace content the caller did not see or an existing entry
 * @summary Carries status code `409`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesConflictError
 * @extends FilesError
 * @category Plugins
 */
export class FilesConflictError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "FilesConflictError", 409);
  }
}

/**
 * @description Raised when a save targets a binary file
 * @summary Carries status code `415`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesUnsupportedContentError
 * @extends FilesError
 * @category Plugins
 */
export class FilesUnsupportedContentError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "FilesUnsupportedContentError", 415);
  }
}

/**
 * @description Raised when the text cannot be written in the encoding of the file
 * @summary Carries status code `422`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesUnprocessableError
 * @extends FilesError
 * @category Plugins
 */
export class FilesUnprocessableError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "FilesUnprocessableError", 422);
  }
}

/**
 * @description Raised when git passes its time limit
 * @summary Carries status code `503`.
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @class FilesGitTimeoutError
 * @extends FilesError
 * @category Plugins
 */
export class FilesGitTimeoutError extends FilesError {
  constructor(msg: string | Error | unknown) {
    super(msg, "FilesGitTimeoutError", 503);
  }
}

/** Why an extra failed to install. */
export type ExtraFailureCode = "integrity" | "network" | "too-large" | "failed";

/**
 * @description Raised when an extra cannot be installed
 * @summary Carries status code `502`; `reason` is reported in the job state.
 * @param {ExtraFailureCode} reason - why the install failed.
 * @param {string} msg - the failure message.
 * @class ExtraFailure
 * @extends FilesError
 * @category Plugins
 */
export class ExtraFailure extends FilesError {
  constructor(
    readonly reason: ExtraFailureCode,
    msg: string
  ) {
    super(msg, "ExtraFailure", 502);
  }
}

/**
 * @description Raised when a grammar of the `languages` extra cannot be loaded
 * @summary Carries status code `500`; the editor then keeps plain text.
 * @param {string} msg - the failure message.
 * @class FilesLanguageError
 * @extends FilesError
 * @category Plugins
 */
export class FilesLanguageError extends FilesError {
  constructor(msg: string) {
    super(msg, "FilesLanguageError", 500);
  }
}

/**
 * @description Coerce an unknown failure into a files {@link BaseError}
 * @summary Passes an existing `BaseError` through unchanged and otherwise
 * wraps the error message in a new {@link FilesError} with the given name. Use
 * it at service boundaries so no raw `Error` escapes the plugin.
 * @param {unknown} error - the caught failure.
 * @param {string} message - the leading context message.
 * @param {string} [name="FilesError"] - the name of the wrapper error.
 * @returns {BaseError} the original or wrapped decaf error.
 * @function asFilesError
 * @category Plugins
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { asFilesError } from "@decaf-ts/harness-files";
 *
 * try {
 *   await readSomething();
 * } catch (error: unknown) {
 *   throw asFilesError(error, "Failed to read files settings");
 * }
 * ```
 */
export function asFilesError(
  error: unknown,
  message: string,
  name: string = "FilesError"
): BaseError {
  if (error instanceof BaseError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new FilesError(`${message}: ${detail}`, name);
}

export type FilesOpenErrorReason =
  | "FILES_OPEN_INVALID_PATH"
  | "FILES_OPEN_FORBIDDEN"
  | "FILES_OPEN_DISABLED"
  | "FILES_OPEN_NOT_FOUND"
  | "FILES_OPEN_UNSUPPORTED"
  | "FILES_OPEN_FAILED";

const OPEN_STATUS: Record<FilesOpenErrorReason, number> = {
  FILES_OPEN_INVALID_PATH: 400,
  FILES_OPEN_FORBIDDEN: 403,
  FILES_OPEN_DISABLED: 403,
  FILES_OPEN_NOT_FOUND: 404,
  FILES_OPEN_UNSUPPORTED: 400,
  FILES_OPEN_FAILED: 502,
};

export class FilesOpenError extends FilesError {
  readonly reason: FilesOpenErrorReason;

  constructor(reason: FilesOpenErrorReason, message: string) {
    super(message, "FilesOpenError", OPEN_STATUS[reason]);
    this.reason = reason;
  }
}
