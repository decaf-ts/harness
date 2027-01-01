/**
 * @description Shared argument parsing, schema building, handle resolution and error mapping helpers for control surface providers.
 * @summary Resolves host services, builds closed argument schemas, validates
 * string/number arguments, normalizes typed handles, and maps host errors to
 * dcp-1 control errors.
 */
import { Service } from "@decaf-ts/core";
import {
  controlError,
  isControlError,
  parseHandle,
  type ControlHandler,
  type ControlJsonSchema,
} from "@decaf-ts/integrations/control";

/**
 * @description Resolves a host service from the decaf container without throwing
 * @template T The expected host service type.
 * @param {string} key - the service key.
 * @return {T | undefined} the service instance, or undefined when it is not registered.
 * @function hostService
 * @category Control
 * @memberOf module:harness-control
 */
export function hostService<T = any>(key: string): T | undefined {
  try {
    return Service.get(key) as T;
  } catch {
    return undefined;
  }
}

/**
 * @description Resolves a required host service from the decaf container
 * @template T The expected host service type.
 * @param {string} key - the service key.
 * @return {T} the registered service instance.
 * @throws {ControlError} `CAPABILITY_UNAVAILABLE` when the service is not registered.
 * @function requireHostService
 * @category Control
 * @memberOf module:harness-control
 */
export function requireHostService<T = any>(key: string): T {
  const service = hostService<T>(key);
  if (!service) {
    throw controlError("CAPABILITY_UNAVAILABLE", `service ${key} is unavailable`, {
      service: key,
    });
  }
  return service;
}

/**
 * @description Builds a closed JSON object schema for control op arguments
 * @param {Record<string, ControlJsonSchema>} [properties={}] - the allowed object properties.
 * @param {string[]} [required] - required property names.
 * @return {ControlJsonSchema} the object schema with `additionalProperties: false`.
 * @function objectSchema
 * @category Control
 * @memberOf module:harness-control
 */
export function objectSchema(
  properties: Record<string, ControlJsonSchema> = {},
  required?: string[]
): ControlJsonSchema {
  return {
    type: "object",
    properties,
    ...(required && required.length ? { required } : {}),
    additionalProperties: false,
  };
}

/**
 * @description Reads and trims a string control argument
 * @param {Record<string, unknown>} args - the op arguments.
 * @param {string} key - the argument key.
 * @param {boolean} [required=false] - when true, absence raises `VALIDATION`.
 * @return {string | undefined} the trimmed string, or undefined when absent and optional.
 * @function stringArg
 * @category Control
 * @memberOf module:harness-control
 */
export function stringArg(
  args: Record<string, unknown>,
  key: string,
  required = false
): string | undefined {
  const value = args[key];
  if (value === undefined || value === null) {
    if (required) {
      throw controlError("VALIDATION", `${key} is required`);
    }
    return undefined;
  }
  if (typeof value !== "string" || !value.trim()) {
    throw controlError("VALIDATION", `${key} must be a non-empty string`);
  }
  return value.trim();
}

/**
 * @description Reads and bounds an integer control argument
 * @param {Record<string, unknown>} args - the op arguments.
 * @param {string} key - the argument key.
 * @param {{ min?: number, max?: number, fallback?: number }} [options={}] - bounds and fallback for absent values.
 * @return {number | undefined} the validated integer, or the fallback when absent.
 * @function numberArg
 * @category Control
 * @memberOf module:harness-control
 */
export function numberArg(
  args: Record<string, unknown>,
  key: string,
  options: { min?: number; max?: number; fallback?: number } = {}
): number | undefined {
  const value = args[key];
  if (value === undefined || value === null || value === "") {
    return options.fallback;
  }
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || !Number.isInteger(number)) {
    throw controlError("VALIDATION", `${key} must be an integer`);
  }
  if (options.min !== undefined && number < options.min) {
    throw controlError("VALIDATION", `${key} must be at least ${options.min}`);
  }
  if (options.max !== undefined && number > options.max) {
    throw controlError("VALIDATION", `${key} must be at most ${options.max}`);
  }
  return number;
}

/**
 * @description Normalizes a handle or raw id string
 * @summary Parses typed control handles (`s:<type>:<id>`) to their underlying
 * id and returns other non-empty strings trimmed; non-strings and blanks yield undefined.
 * @param {unknown} value - the candidate handle or id.
 * @return {string | undefined} the normalized id.
 * @function handleId
 * @category Control
 * @memberOf module:harness-control
 */
export function handleId(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("s:") && trimmed.split(":").length >= 3) {
    try {
      return parseHandle(trimmed).id;
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

/**
 * @description Resolves a target id from named arguments or the request target
 * @param {Record<string, unknown>} args - the op arguments.
 * @param {string[]} keys - argument keys checked in order.
 * @param {unknown} target - fallback request target.
 * @return {string | undefined} the first non-empty id found.
 * @function argOrTarget
 * @category Control
 * @memberOf module:harness-control
 */
export function argOrTarget(
  args: Record<string, unknown>,
  keys: string[],
  target: unknown
): string | undefined {
  for (const key of keys) {
    const id = handleId(args[key]);
    if (id) return id;
  }
  return handleId(target);
}

/**
 * @description Maps a host service error to a dcp-1 control error
 * @summary Leaves existing control errors untouched; otherwise maps HTTP
 * status codes and common error names to `NOT_FOUND`, `CONFLICT`,
 * `POLICY_DENIED`, `VALIDATION`, `CAPABILITY_UNAVAILABLE`, falling back to
 * `INTERNAL`.
 * @param {unknown} error - the thrown host error.
 * @return {never} always throws a control error.
 * @function wrapHostError
 * @category Control
 * @memberOf module:harness-control
 */
export function wrapHostError(error: unknown): never {
  if (isControlError(error)) throw error;
  const raw = error as
    | {
        statusCode?: number;
        status?: number;
        code?: number | string;
        name?: string;
        message?: string;
        getStatus?: () => number;
      }
    | undefined;
  const status =
    typeof raw?.statusCode === "number"
      ? raw.statusCode
      : typeof raw?.status === "number"
        ? raw.status
        : typeof raw?.getStatus === "function"
          ? raw.getStatus()
          : typeof raw?.code === "number"
            ? raw.code
            : undefined;
  const name = raw?.name ?? "";
  const message = raw?.message ?? String(error);
  if (status === 404 || /NotFound/i.test(name)) {
    throw controlError("NOT_FOUND", message);
  }
  if (status === 409 || /Conflict/i.test(name)) {
    throw controlError("CONFLICT", message);
  }
  if (status === 403 || /Forbidden|Denied|Policy/i.test(name)) {
    throw controlError("POLICY_DENIED", message);
  }
  if (status === 401) {
    throw controlError("POLICY_DENIED", message);
  }
  if (status === 400 || /Validation|Invalid/i.test(name)) {
    throw controlError("VALIDATION", message);
  }
  if (status === 503 || /Unavailable/i.test(name)) {
    throw controlError("CAPABILITY_UNAVAILABLE", message);
  }
  throw controlError("INTERNAL", message);
}

/**
 * @description Wraps a control handler so host errors become control errors
 * @param {ControlHandler} handler - the surface handler.
 * @return {ControlHandler} a handler that routes thrown errors through {@link wrapHostError}.
 * @function guardedHandler
 * @category Control
 * @memberOf module:harness-control
 */
export function guardedHandler(
  handler: ControlHandler
): ControlHandler {
  return async (args, context) => {
    try {
      return await handler(args, context);
    } catch (error) {
      return wrapHostError(error);
    }
  };
}

/**
 * @description Returns today's date as a local `YYYY-MM-DD` string
 * @return {string} the current local date.
 * @function todayLocal
 * @category Control
 * @memberOf module:harness-control
 */
export function todayLocal(): string {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * @description Returns a local `YYYY-MM-DD` date `days` days in the past
 * @param {number} days - number of days to subtract from today.
 * @return {string} the local date string.
 * @function daysAgoLocal
 * @category Control
 * @memberOf module:harness-control
 */
export function daysAgoLocal(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
