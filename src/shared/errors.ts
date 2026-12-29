import {
  BaseError,
  InternalError,
  NotFoundError,
} from "@decaf-ts/db-decorators";
import { ConnectionError } from "@decaf-ts/core";

/**
 * @description Base error for every failure raised by the harness runtime
 * @summary Extends the decaf {@link InternalError} hierarchy so every harness
 * failure carries an HTTP status code and a stable name instead of a raw
 * `Error`. Services throw this (or one of its siblings) and log through
 * `logCtx(...)` before propagating.
 * @class HarnessError
 * @category Errors
 * @example
 * ```typescript
 * throw new HarnessError("event channel is already bound to another mode");
 * ```
 */
export class HarnessError extends InternalError {
  constructor(
    msg: string | Error | unknown,
    name: string = "HarnessError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * @description Error (500) raised when a persistence table lock cannot be read or written
 * @summary The file system refused it, for example on a full disk or without
 * permission. The message names the file and the cause.
 * @class PersistenceLockError
 * @category Errors
 * @example
 * ```typescript
 * throw new PersistenceLockError("The persistence lock could not be taken");
 * ```
 */
export class PersistenceLockError extends HarnessError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PersistenceLockError", 500);
  }
}

/**
 * @description Error (503) raised when a persistence table lock stays held past the wait limit
 * @summary The same lock file stayed for the whole wait window and its owner is
 * not proven dead (a stuck server, another host or container, or a file that
 * names no owner), or other servers kept the table busy for a minute. The write
 * fails instead of hanging forever; the message names the file and, in the first
 * case, says when it is safe to delete it by hand.
 * @class PersistenceLockTimeoutError
 * @category Errors
 * @example
 * ```typescript
 * throw new PersistenceLockTimeoutError("Timed out waiting for persistence lock");
 * ```
 */
export class PersistenceLockTimeoutError extends HarnessError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PersistenceLockTimeoutError", 503);
  }
}

/**
 * @description Error (404) raised when a session cannot be located
 * @summary Extends {@link NotFoundError}; used by the session log whenever a
 * caller references a session id that has no persisted {@link Session} row.
 * @class SessionNotFoundError
 * @category Errors
 * @example
 * ```typescript
 * throw new SessionNotFoundError(`Session "${sessionId}" was not found`);
 * ```
 */
export class SessionNotFoundError extends NotFoundError {
  constructor(msg: string | Error | unknown) {
    super(msg);
  }
}

/**
 * @description Error (500) raised when a tool execution fails
 * @summary Wraps the original tool failure so callers can distinguish a tool
 * crash from a repository or transport failure while still receiving a
 * decaf {@link BaseError} subclass.
 * @class ToolExecutionError
 * @category Errors
 * @example
 * ```typescript
 * throw new ToolExecutionError(new Error("shell exited with status 1"));
 * ```
 */
export class ToolExecutionError extends InternalError {
  constructor(msg: string | Error | unknown) {
    super(msg, "ToolExecutionError", 500);
  }
}

/**
 * @description Error (503) raised by an LLM service
 * @summary Extends the core {@link ConnectionError} hierarchy so provider
 * connectivity failures surface with the decaf connection status code.
 * @class LlmServiceError
 * @category Errors
 * @example
 * ```typescript
 * throw new LlmServiceError("deepseek endpoint rejected the request");
 * ```
 */
export class LlmServiceError extends ConnectionError {
  constructor(msg: string | Error) {
    super(msg);
  }
}

/**
 * @description Error (500) raised when a harness plugin cannot be loaded
 * @summary Covers manifest parsing, module resolution, and bundle registration
 * failures produced by the plugin loader.
 * @class PluginLoadError
 * @category Errors
 * @example
 * ```typescript
 * throw new PluginLoadError(`plugin "${name}" has no decaf.plugin manifest`);
 * ```
 */
export class PluginLoadError extends InternalError {
  readonly details?: Record<string, unknown>;
  readonly originalError?: unknown;
  readonly restoreError?: unknown;

  constructor(
    msg: string | Error | unknown,
    options?: {
      code?: number;
      details?: Record<string, unknown>;
      originalError?: unknown;
      restoreError?: unknown;
    }
  ) {
    super(msg, "PluginLoadError", options?.code ?? 500);
    this.details = options?.details;
    this.originalError = options?.originalError;
    this.restoreError = options?.restoreError;
  }
}

/**
 * @description Error (409) raised when a plugin switch is refused because the configuration of the server keeps it off
 * @summary Thrown when the boot kill-switch (`plugins.disabled`) refuses to turn a
 * plugin on. The message carries no path, secret or stack, and its class name is
 * the reason the screen translates.
 * @class PluginDisabledByConfigError
 * @category Errors
 * @example
 * ```ts
 * throw new PluginDisabledByConfigError('Plugin "x" was not changed: it is turned off by the configuration of the server');
 * ```
 */
export class PluginDisabledByConfigError extends HarnessError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PluginDisabledByConfigError", 409);
  }
}

/**
 * @description Error (409) raised when a plugin switch is refused because the server does not trust the plugin
 * @summary Thrown when activation leaves the plugin off without a dependency or
 * configuration reason. The class name is the reason the screen translates.
 * @class PluginNotTrustedError
 * @category Errors
 * @example
 * ```ts
 * throw new PluginNotTrustedError('Plugin "x" was not changed: the server does not trust it');
 * ```
 */
export class PluginNotTrustedError extends HarnessError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PluginNotTrustedError", 409);
  }
}

/**
 * @description Error (409) raised when a plugin switch names a plugin that is not installed
 * @summary Thrown when the plugin was uninstalled or is not present in the loader;
 * distinct from {@link PluginNotTrustedError}. The class name is the reason the
 * screen translates.
 * @class PluginNotInstalledError
 * @category Errors
 * @example
 * ```ts
 * throw new PluginNotInstalledError('Plugin "x" was not changed: it is not installed');
 * ```
 */
export class PluginNotInstalledError extends HarnessError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PluginNotInstalledError", 409);
  }
}

/**
 * @description Error (409) raised when a plugin switch is refused because the plugin waits for another plugin or service
 * @summary Thrown when activation stays pending on an unmet `dependsOn` plugin or
 * `inject` service. The message names what it waits for; the class name is the
 * reason the screen translates.
 * @class PluginMissingDependencyError
 * @category Errors
 * @example
 * ```ts
 * throw new PluginMissingDependencyError('Plugin "x" was not changed: it waits for: dep');
 * ```
 */
export class PluginMissingDependencyError extends HarnessError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PluginMissingDependencyError", 409);
  }
}

/**
 * @description Error (409) raised when an operator toggle did not change the plugin for another reason
 * @summary Used when a disable leaves the plugin on or another refusal has no
 * more specific reason. The class name survives the production masking of the
 * server so the screen can tell it apart.
 * @class PluginToggleRefusedError
 * @category Errors
 * @example
 * ```ts
 * throw new PluginToggleRefusedError('Plugin "x" was not changed: it is still on');
 * ```
 */
export class PluginToggleRefusedError extends HarnessError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PluginToggleRefusedError", 409);
  }
}

/**
 * @description Error (409) raised when two plugin owners register the same route
 * @summary Extends {@link HarnessError}; the message names both owners so the
 * collision is actionable.
 * @class PluginRouteConflictError
 * @category Errors
 */
export class PluginRouteConflictError extends HarnessError {
  constructor(msg: string | Error | unknown) {
    super(msg, "PluginRouteConflictError", 409);
  }
}

/**
 * @description Error (500) raised when a plugin management operation fails
 * @summary Covers install/update/remove/activation-management failures that
 * leave the loader in a clearly reported state. For transactional updates the
 * message carries both the original update failure and any rollback failure so
 * operators can distinguish a restored plugin from a partially restored one.
 * @class PluginManagementError
 * @category Errors
 * @example
 * ```typescript
 * throw new PluginManagementError("Failed to update plugin \"demo\": register threw");
 * ```
 */
export class PluginManagementError extends HarnessError {
  readonly originalError?: unknown;
  readonly restoreError?: unknown;

  constructor(
    msg: string | Error | unknown,
    originalError?: unknown,
    restoreError?: unknown
  ) {
    super(msg, "PluginManagementError", 500);
    this.originalError = originalError;
    this.restoreError = restoreError;
  }
}

/**
 * @description Error (403) raised when an admitted device calls a route outside the one device list
 * @summary The route is not in `src/shared/remote/device-routes.ts` (or is terminal-only while
 * "Terminal on devices" is off); `RemotePolicy` refuses it to a remote visitor unless the visitor was admitted
 * with the terminal switch on.
 * @class ComputerOnlyError
 * @category Errors
 * @example
 * ```typescript
 * throw new ComputerOnlyError("Only this computer may start remote control");
 * ```
 */
export class ComputerOnlyError extends HarnessError {
  constructor(msg: string = "This action is only available on this computer") {
    super(msg, "ComputerOnlyError", 403);
  }
}

/**
 * @description Describe any thrown value as a safe, non-empty error message
 * @summary Returns `error.message` for `Error` instances, stringifies any other
 * thrown value, and falls back to `"Unknown error"` when the message is empty or
 * coercion throws. Hostile thrown values therefore cannot crash diagnostics;
 * {@link asHarnessError} uses this helper to preserve the original message.
 * @param {unknown} error - the thrown value to describe.
 * @return {string} a non-empty description safe for logs and status fields.
 * @function describeError
 * @category Errors
 */
export function describeError(error: unknown): string {
  try {
    if (error instanceof Error) {
      const message = error.message;
      if (typeof message === "string" && message.length > 0) return message;
      return "Unknown error";
    }
    const text = String(error);
    return text.length > 0 ? text : "Unknown error";
  } catch {
    return "Unknown error";
  }
}

/**
 * @description Normalize any thrown value into a harness {@link BaseError}
 * @summary Returns the original error untouched when it already belongs to the
 * decaf {@link BaseError} hierarchy (inspecting the value is guarded against
 * hostile throws); otherwise wraps it in a {@link HarnessError} using the
 * detail from {@link describeError} to preserve the original message. Use this
 * at service boundaries so no raw `Error` escapes the runtime.
 * @param {unknown} error - the thrown value to normalize.
 * @param {string} message - the context message describing the failed operation.
 * @param {string} [name] - the name recorded on the wrapped harness error.
 * @return {BaseError} the original or wrapped decaf error.
 * @function asHarnessError
 * @category Errors
 */
export function asHarnessError(
  error: unknown,
  message: string,
  name: string = "HarnessError"
): BaseError {
  try {
    if (error instanceof BaseError) return error;
  } catch {
    // Hostile thrown values fall through to the safe description path.
  }
  const detail = describeError(error);
  return new HarnessError(`${message}: ${detail}`, name);
}

/**
 * @description Error (402) raised when a budget cap stops a model call
 * @summary Thrown before a provider call when the company, the project, the
 * provider or the task reached its cap; the message names the cap and what was
 * spent against its limit.
 * @class BudgetReachedError
 * @category Errors
 * @example
 * ```ts
 * throw new BudgetReachedError('Budget reached: task "Login" reached 1.2 of 1 USD. Raise it in the settings, or in the card of the task, and send again.');
 * ```
 */
export class BudgetReachedError extends HarnessError {
  constructor(msg: string | Error | unknown) {
    super(msg, "BudgetReachedError", 402);
  }
}
