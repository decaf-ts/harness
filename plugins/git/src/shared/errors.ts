/**
 * @module harness-git/shared/errors
 * @description Error hierarchy of the git plugin.
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries
 * a stable name and HTTP status code. Messages never carry file contents,
 * commit messages or diffs.
 */
import { BaseError, InternalError, NotFoundError } from "@decaf-ts/db-decorators";

/**
 * @description Base error of the git plugin
 * @param {string | Error | unknown} msg - the failure message or cause.
 * @param {string} [name="GitPluginError"] - the error name.
 * @param {number} [code=500] - the HTTP status code.
 * @class GitPluginError
 * @extends InternalError
 */
export class GitPluginError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "GitPluginError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised (400) for a malformed path, hash, revision or request
 * @class GitValidationError
 * @extends GitPluginError
 */
export class GitValidationError extends GitPluginError {
  constructor(msg: string | Error | unknown) {
    super(msg, "GitValidationError", 400);
  }
}

/**
 * @description Raised (403) for a non-local change, an escape or a sandbox denial
 * @class GitForbiddenError
 * @extends GitPluginError
 */
export class GitForbiddenError extends GitPluginError {
  constructor(msg: string | Error | unknown) {
    super(msg, "GitForbiddenError", 403);
  }
}

/**
 * @description Raised (404) when a workspace, repository or file is absent
 * @class GitNotFoundError
 * @extends NotFoundError
 */
export class GitNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Raised (413) when a git answer or file passes its byte limit
 * @class GitTooLargeError
 * @extends GitPluginError
 */
export class GitTooLargeError extends GitPluginError {
  constructor(msg: string | Error | unknown) {
    super(msg, "GitTooLargeError", 413);
  }
}

/**
 * @description Raised (502) when git or the model refuses or fails
 * @class GitUpstreamError
 * @extends GitPluginError
 */
export class GitUpstreamError extends GitPluginError {
  constructor(msg: string | Error | unknown) {
    super(msg, "GitUpstreamError", 502);
  }
}

/**
 * @description Raised (503) when git times out or a required service is unavailable
 * @class GitUnavailableError
 * @extends GitPluginError
 */
export class GitUnavailableError extends GitPluginError {
  constructor(msg: string | Error | unknown) {
    super(msg, "GitUnavailableError", 503);
  }
}

/**
 * @description Wrap an unknown failure as a {@link GitPluginError}
 * @param {unknown} error - the caught value.
 * @param {string} fallback - message used when the value is not an Error.
 * @param {number} [code=500] - status used for the wrapper.
 * @return {BaseError} the original BaseError or a new wrapper.
 * @function asGitError
 */
export function asGitError(
  error: unknown,
  fallback: string,
  code: number = 500
): BaseError {
  if (error instanceof BaseError) return error;
  const message = error instanceof Error ? error.message : fallback;
  return new GitPluginError(message, "GitPluginError", code);
}
