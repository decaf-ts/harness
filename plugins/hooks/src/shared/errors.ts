/**
 * @module harness-hooks/shared/errors
 * @description Error hierarchy of the hooks plugin.
 * @summary Extends the decaf `InternalError` hierarchy so every failure carries
 * a stable name and HTTP status code.
 */
import { InternalError } from "@decaf-ts/db-decorators";

/** Error name attached to denied tool calls produced by a hook. */
export const HOOK_ERROR_NAME = "HookError";
/** Tool error code for a call a `PreToolUse` hook denied. */
export const HOOK_DENIED = "HOOK_DENIED";
/** Tool error code for a result a `PostToolUse` hook blocked. */
export const HOOK_BLOCKED = "HOOK_BLOCKED";

/**
 * @description Base error of the hooks plugin
 * @class HooksError
 * @extends InternalError
 * @category Plugins
 */
export class HooksError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "HooksError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Raised (400) for invalid hook settings or trust input
 * @class HooksValidationError
 * @extends HooksError
 * @category Plugins
 */
export class HooksValidationError extends HooksError {
  constructor(msg: string | Error | unknown) {
    super(msg, "HooksValidationError", 400);
  }
}

/**
 * @description Raised (403) when a hooks route is called from a non-local caller
 * @class HooksForbiddenError
 * @extends HooksError
 * @category Plugins
 */
export class HooksForbiddenError extends HooksError {
  constructor(msg: string | Error | unknown) {
    super(msg, "HooksForbiddenError", 403);
  }
}

/**
 * @description Raised (404) for an unknown hook source or trust record
 * @class HooksNotFoundError
 * @extends HooksError
 * @category Plugins
 */
export class HooksNotFoundError extends HooksError {
  constructor(msg: string | Error | unknown) {
    super(msg, "HooksNotFoundError", 404);
  }
}
