import { InternalError, NotFoundError } from "@decaf-ts/db-decorators";
import { redactSecrets } from "./redaction.js";

/**
 * @description Base error raised by the creator request pipeline.
 * @summary Carries an HTTP-style status code so the Nest adapter maps stage
 * failures consistently. Subclasses set a stable `name` and code.
 * @class CreatorPipelineError
 * @extends InternalError
 * @memberOf module:harness-creator
 * @category Plugins
 * @example
 * ```typescript
 * throw new CreatorPipelineError("The plan is stale", "CreatorPipelineError", 409);
 * ```
 */
export class CreatorPipelineError extends InternalError {
  /**
   * @description Builds a pipeline error.
   * @param {string | Error | unknown} msg The message, error, or value describing the failure.
   * @param {string} [name] Stable error name, defaults to `CreatorPipelineError`.
   * @param {number} [code] HTTP-style status code, defaults to `400`.
   */
  constructor(
    msg: string | Error | unknown,
    name = "CreatorPipelineError",
    code = 400
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Error raised when a creator request id cannot be found.
 * @class CreatorRequestNotFoundError
 * @extends NotFoundError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class CreatorRequestNotFoundError extends NotFoundError {
  /**
   * @description Builds a not-found error for a creator request.
   * @param {string} msg The message describing the missing request.
   */
  constructor(msg: string) {
    super(msg);
  }
}

/**
 * @description Error raised when a stage is invoked from an invalid status.
 * @summary Maps to HTTP 409 so the client can distinguish state-machine
 * violations from validation errors.
 * @class CreatorStageError
 * @extends CreatorPipelineError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class CreatorStageError extends CreatorPipelineError {
  /**
   * @description Builds a stage error with code `409`.
   * @param {string | Error | unknown} msg The message or cause describing the violation.
   */
  constructor(msg: string | Error | unknown) {
    super(msg, "CreatorStageError", 409);
  }
}

/**
 * @description Error raised when a human approval operation lacks a valid credential
 * @summary Maps to HTTP 401 because approval decisions, apply, and rollback
 * require a verified human credential or single-use nonce.
 * @class CreatorApprovalUnauthorizedError
 * @extends CreatorPipelineError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class CreatorApprovalUnauthorizedError extends CreatorPipelineError {
  constructor(msg: string | Error | unknown) {
    super(msg, "CreatorApprovalUnauthorizedError", 401);
  }
}

/**
 * @description Error raised when apply is attempted without a recorded approval.
 * @summary Maps to HTTP 403 because apply requires an explicit approval after
 * the preview.
 * @class CreatorApprovalRequiredError
 * @extends CreatorPipelineError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class CreatorApprovalRequiredError extends CreatorPipelineError {
  /**
   * @description Builds an approval-required error with code `403`.
   * @param {string | Error | unknown} msg The message or cause describing the missing approval.
   */
  constructor(msg: string | Error | unknown) {
    super(msg, "CreatorApprovalRequiredError", 403);
  }
}

/**
 * @description Error raised by sandbox or configuration plumbing.
 * @summary Maps to HTTP 500 for unexpected filesystem or loader failures.
 * @class CreatorSandboxError
 * @extends CreatorPipelineError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class CreatorSandboxError extends CreatorPipelineError {
  /**
   * @description Builds a sandbox error with code `500`.
   * @param {string | Error | unknown} msg The message or cause describing the failure.
   */
  constructor(msg: string | Error | unknown) {
    super(msg, "CreatorSandboxError", 500);
  }
}

/**
 * @description Error raised when a sandboxed package fails validation or build.
 * @summary Maps to HTTP 422 because the request was well formed but the built
 * package is invalid.
 * @class CreatorBuildError
 * @extends CreatorPipelineError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class CreatorBuildError extends CreatorPipelineError {
  /** Optional partial build result captured when a build step failed. */
  readonly buildResult?: unknown;

  constructor(msg: string | Error | unknown, buildResult?: unknown) {
    super(msg, "CreatorBuildError", 422);
    this.buildResult = buildResult;
  }
}

/**
 * @description Conflict error raised when an approval digest no longer matches
 * the current preview digest
 * @summary Maps to HTTP 409 to force a fresh preview review before apply.
 * @class CreatorPreviewDigestMismatch
 * @extends CreatorPipelineError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class CreatorPreviewDigestMismatch extends CreatorPipelineError {
  constructor(msg: string | Error | unknown) {
    super(msg, "CreatorPreviewDigestMismatch", 409);
  }
}

/**
 * @description Forbidden error raised when generated files violate creator policy
 * @summary Maps to HTTP 403 and carries the redacted violation labels.
 * @class CreatorPolicyError
 * @extends CreatorPipelineError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export class CreatorPolicyError extends CreatorPipelineError {
  /** Redacted policy violation labels that caused the rejection. */
  readonly violations: string[];

  constructor(msg: string | Error | unknown, violations: string[] = []) {
    super(msg, "CreatorPolicyError", 403);
    this.violations = [...violations];
  }
}

/**
 * @description Normalizes any thrown value into a `CreatorPipelineError`.
 * @summary Returns the error unchanged when it already is one; otherwise wraps
 * its redacted message with the supplied context and code `500`. The detail is
 * redacted against `environment` so a loader or filesystem error that echoes a
 * secret cannot reach the HTTP error envelope.
 * @param {unknown} error The thrown value to normalize.
 * @param {string} message Context prepended to the wrapped detail.
 * @param {NodeJS.ProcessEnv} [environment] Environment used to redact the detail, defaults to `process.env`.
 * @return {CreatorPipelineError} a pipeline error safe to rethrow.
 * @function asCreatorPipelineError
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function asCreatorPipelineError(
  error: unknown,
  message: string,
  environment: NodeJS.ProcessEnv = process.env
): CreatorPipelineError {
  if (error instanceof CreatorPipelineError) {
    return redactCreatorPipelineError(error, environment);
  }
  const detail =
    error instanceof Error ? error.message : String(error);
  return new CreatorPipelineError(
    `${message}: ${redactSecrets(detail, environment)}`,
    "CreatorPipelineError",
    500
  );
}

function redactCreatorPipelineError(
  error: CreatorPipelineError,
  environment: NodeJS.ProcessEnv
): CreatorPipelineError {
  const message =
    typeof error.message === "string" ? error.message : String(error.message);
  const redactedMessage = redactSecrets(message, environment);
  const stack = typeof error.stack === "string" ? error.stack : undefined;
  const redactedStack =
    typeof stack === "string" ? redactSecrets(stack, environment) : stack;
  if (redactedMessage === message && redactedStack === stack) return error;
  Object.defineProperty(error, "message", {
    value: redactedMessage,
    writable: true,
    enumerable: false,
    configurable: true,
  });
  if (typeof redactedStack === "string") {
    Object.defineProperty(error, "stack", {
      value: redactedStack,
      writable: true,
      enumerable: false,
      configurable: true,
    });
  }
  return error;
}
