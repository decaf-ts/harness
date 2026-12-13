import { InternalError } from "@decaf-ts/db-decorators";

/**
 * @module harness-sandbox-bwrap/shared/errors
 * @summary Error hierarchy for the Bubblewrap runner plugin. Every failure is
 * a decaf `BaseError` subclass; the stable `sandboxCode` values let the host
 * classify an unavailable runner separately from an invalid policy.
 * @category Plugins
 */

/**
 * @description Stable sandbox error codes surfaced by the plugin
 * @typedef {string} SandboxBwrapErrorCode
 * @category Plugins
 */
export type SandboxBwrapErrorCode =
  | "SANDBOX_UNAVAILABLE"
  | "SANDBOX_INVALID"
  | "SANDBOX_INVALID_ROOT"
  | "SANDBOX_RUNNER_FAILED";

/**
 * @description Base error for every failure raised by the plugin
 * @summary Extends the decaf {@link InternalError} hierarchy so the host
 * receives a status code and a stable name instead of a raw `Error`.
 * @class SandboxBwrapError
 * @extends InternalError
 * @category Plugins
 */
export class SandboxBwrapError extends InternalError {
  readonly sandboxCode: SandboxBwrapErrorCode;

  constructor(
    msg: string,
    sandboxCode: SandboxBwrapErrorCode = "SANDBOX_INVALID",
    code = 500
  ) {
    super(msg, sandboxCode, code);
    this.name = "SandboxBwrapError";
    this.sandboxCode = sandboxCode;
  }
}

/**
 * @description Raised when Bubblewrap cannot run on this host or platform
 * @summary This is the fail-closed signal: the caller must not run the command
 * unconfined. Carries `sandboxCode: "SANDBOX_UNAVAILABLE"` and HTTP 503.
 * @class SandboxBwrapUnavailableError
 * @extends SandboxBwrapError
 * @category Plugins
 */
export class SandboxBwrapUnavailableError extends SandboxBwrapError {
  constructor(detail: string) {
    super(
      `bwrap sandbox runner is unavailable; refusing to run the command unconfined: ${detail}`,
      "SANDBOX_UNAVAILABLE",
      503
    );
    this.name = "SandboxUnavailableError";
  }
}

/**
 * @description Raised when a resolved policy cannot be expressed as a profile
 * @class SandboxBwrapInvalidPolicyError
 * @extends SandboxBwrapError
 * @category Plugins
 */
export class SandboxBwrapInvalidPolicyError extends SandboxBwrapError {
  constructor(message: string) {
    super(message, "SANDBOX_INVALID", 400);
    this.name = "SandboxBwrapInvalidPolicyError";
  }
}

/**
 * @description Raised when a writable root is not a canonical directory
 * @class SandboxBwrapInvalidRootError
 * @extends SandboxBwrapError
 * @category Plugins
 */
export class SandboxBwrapInvalidRootError extends SandboxBwrapError {
  readonly path: string;

  constructor(path: string, detail: string, subject = "writable root") {
    super(
      `Invalid ${subject} ${JSON.stringify(path)}: ${detail}`,
      "SANDBOX_INVALID_ROOT",
      400
    );
    this.name = "SandboxBwrapInvalidRootError";
    this.path = path;
  }
}

/**
 * @description Raised when the Bubblewrap wrapper itself failed
 * @class SandboxBwrapRunnerFailureError
 * @extends SandboxBwrapError
 * @category Plugins
 */
export class SandboxBwrapRunnerFailureError extends SandboxBwrapError {
  readonly detail: string;

  constructor(detail: string) {
    super(
      `bwrap sandbox runner failed before executing the command: ${detail}`,
      "SANDBOX_RUNNER_FAILED",
      502
    );
    this.name = "SandboxBwrapRunnerFailureError";
    this.detail = detail;
  }
}

/**
 * @description Whether an error is the fail-closed unavailable signal
 * @param {unknown} error - the thrown value to inspect.
 * @return {boolean} true for a {@link SandboxBwrapUnavailableError} or any
 * error carrying `sandboxCode: "SANDBOX_UNAVAILABLE"`.
 * @function isSandboxBwrapUnavailable
 * @category Plugins
 */
export function isSandboxBwrapUnavailable(error: unknown): boolean {
  return (
    error instanceof SandboxBwrapUnavailableError ||
    (typeof error === "object" &&
      error !== null &&
      (error as { sandboxCode?: unknown }).sandboxCode === "SANDBOX_UNAVAILABLE")
  );
}
