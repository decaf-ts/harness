import { TaskError } from "../errors";
import type { WorkspaceCheck } from "./models";

/** Names of the checks: lower-case letters, digits and hyphens, 1 to 40 characters. */
export const CHECK_NAME_PATTERN = /^[a-z0-9-]{1,40}$/;

/** Version of the repository file `.harness/checks.json`. */
export const CHECKS_FILE_VERSION = 1;

const MAX_CHECKS = 10;
const MAX_TEXT = 2000;
const MAX_MINUTES = 60;
const DEFAULT_MINUTES = 10;
const MAX_SETUP_MINUTES = 120;
const DEFAULT_SETUP_MINUTES = 30;

const STORED_FIELDS = ["setup", "setupMinutes", "checks", "updatedAt"] as const;
const FILE_FIELDS = ["version", "setup", "setupMinutes", "checks"] as const;
const CHECK_FIELDS = ["name", "run", "minutes"] as const;

/**
 * @description Whether a value is a JSON object
 * @summary Refuses null, arrays and values that are not objects; the error
 * names the field or the place being read.
 * @param {unknown} value - the value read from JSON.
 * @param {string} where - the field or the place named in the error.
 * @return {Record<string, unknown>} the object.
 * @throws {TaskError} (400) when the value is not an object.
 * @function object
 * @category Tasks
 */
export function object(
  value: unknown,
  where: string
): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TaskError(`${where} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

/**
 * @description Refuse any key a JSON object does not allow
 * @param {Record<string, unknown>} value - the object read from JSON.
 * @param {readonly string[]} allowed - the fields it may have.
 * @param {string} where - the place named in the error.
 * @return {void}
 * @throws {TaskError} (400) naming the unknown field.
 * @function keys
 * @category Tasks
 */
export function keys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  where: string
): void {
  const known = new Set(allowed);
  for (const key of Object.keys(value)) {
    if (!known.has(key)) {
      throw new TaskError(`${where} has an unknown field "${key}"`);
    }
  }
}

/**
 * @description Read and bound a time limit in minutes
 * @param {unknown} value - the value read from JSON; absent uses `fallback`.
 * @param {string} where - the field named in the error.
 * @param {number} min - lowest accepted value.
 * @param {number} max - highest accepted value.
 * @param {number} fallback - the value when absent.
 * @return {number} the minutes.
 * @throws {TaskError} (400) when it is not a whole number in the range.
 * @function timeout
 * @category Tasks
 */
export function timeout(
  value: unknown,
  where: string,
  min: number,
  max: number,
  fallback: number
): number {
  if (value === undefined) return fallback;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new TaskError(`${where} must be an integer from ${min} to ${max}`);
  }
  return value;
}

function commandText(
  value: unknown,
  where: string,
  required: boolean
): string | undefined {
  if (value === undefined) {
    if (required) throw new TaskError(`${where} is required`);
    return undefined;
  }
  if (typeof value !== "string") {
    throw new TaskError(`${where} must be a string`);
  }
  if (!value.trim().length || value.length > MAX_TEXT) {
    throw new TaskError(
      `${where} must be between 1 and ${MAX_TEXT} characters`
    );
  }
  return value;
}

/**
 * @description Validate the checks of a workspace or its `.harness/checks.json` file
 * @summary At most 10 checks; each name matches `CHECK_NAME_PATTERN` and is
 * unique; `run` and `setup` have 1 to 2,000 characters; `minutes` is 1 to 60
 * (10 when absent) and `setupMinutes` 1 to 120 (30 when absent). A stored body
 * may also carry `updatedAt` (the stored row it was read at); a file may not.
 * An unknown key, or a version other than 1 in a file, is refused; the error
 * names the field.
 * @param {unknown} value - the parsed JSON object.
 * @param {{ file?: boolean }} [options] - `file` requires `version: 1` and refuses
 * the stored fields' version key when false.
 * @return {{ setup?: string; setupMinutes: number; checks: WorkspaceCheck[] }} the validated checks.
 * @throws {TaskError} (400) when a field is missing or out of its limits.
 * @function validateCi
 * @category Tasks
 */
export function validateCi(
  value: unknown,
  options: { file?: boolean } = {}
): { setup?: string; setupMinutes: number; checks: WorkspaceCheck[] } {
  const where = options.file ? "The checks file" : "The checks";
  const raw = object(value, where);
  keys(raw, options.file ? FILE_FIELDS : STORED_FIELDS, where);
  if (options.file && raw.version !== CHECKS_FILE_VERSION) {
    throw new TaskError(`version must be ${CHECKS_FILE_VERSION}`);
  }
  const setup = commandText(raw.setup, "setup", false);
  const setupMinutes = timeout(
    raw.setupMinutes,
    "setupMinutes",
    1,
    MAX_SETUP_MINUTES,
    DEFAULT_SETUP_MINUTES
  );
  let list: unknown = raw.checks;
  if (list === undefined) list = [];
  if (!Array.isArray(list)) {
    throw new TaskError("checks must be a list");
  }
  if (list.length > MAX_CHECKS) {
    throw new TaskError(`checks must have at most ${MAX_CHECKS} entries`);
  }
  const names = new Set<string>();
  const checks: WorkspaceCheck[] = list.map((entry, index) => {
    const field = `checks[${index}]`;
    const item = object(entry, field);
    keys(item, CHECK_FIELDS, field);
    if (
      typeof item.name !== "string" ||
      !CHECK_NAME_PATTERN.test(item.name)
    ) {
      throw new TaskError(
        `${field}.name must match ${CHECK_NAME_PATTERN.source}`
      );
    }
    if (names.has(item.name)) {
      throw new TaskError(`${field}.name "${item.name}" is repeated`);
    }
    names.add(item.name);
    const run = commandText(item.run, `${field}.run`, true)!;
    const minutes = timeout(
      item.minutes,
      `${field}.minutes`,
      1,
      MAX_MINUTES,
      DEFAULT_MINUTES
    );
    return { name: item.name, run, minutes };
  });
  return {
    ...(setup !== undefined ? { setup } : {}),
    setupMinutes,
    checks,
  };
}
