import { PluginLoadError } from "../../shared/errors";

/**
 * @description JSON-compatible configuration object supplied to a plugin
 * @typedef PluginConfigObject
 * @category Plugins
 */
export type PluginConfigObject = Record<string, unknown>;

const MAX_CONFIG_DEPTH = 24;
const MAX_CONFIG_NODES = 5000;
const MAX_CONFIG_STRING = 100_000;
const MAX_CONFIG_ARRAY = 5000;
const MAX_CONFIG_OBJECT_KEYS = 1000;
const MAX_PATTERN_LENGTH = 512;

/**
 * @description Tests whether a value is a plain JSON-like object
 * @param {unknown} value - value to test.
 * @return {boolean} true for a non-array object with `Object` or `null` prototype.
 * @function isPlainConfigObject
 */
export function isPlainConfigObject(value: unknown): value is PluginConfigObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function configError(message: string): PluginLoadError {
  return new PluginLoadError(message, { code: 400, details: { reason: message } });
}

const FORBIDDEN_CONFIG_KEYS = new Set([
  "__proto__",
  "prototype",
  "constructor",
]);

function isForbiddenConfigKey(key: string): boolean {
  return FORBIDDEN_CONFIG_KEYS.has(key);
}

function assertSafeConfigKey(key: string, path: string): void {
  if (isForbiddenConfigKey(key)) {
    throw configError(`${path}: key "${key}" is not allowed`);
  }
}

function cloneConfigValue(
  value: unknown,
  path: string,
  state: { nodes: number }
): unknown {
  state.nodes += 1;
  if (state.nodes > MAX_CONFIG_NODES) {
    throw configError(`${path}: config exceeds the ${MAX_CONFIG_NODES}-node limit`);
  }
  if (value === null) return null;
  if (typeof value === "string") {
    if (value.length > MAX_CONFIG_STRING) {
      throw configError(
        `${path}: string exceeds the ${MAX_CONFIG_STRING}-character limit`
      );
    }
    return value;
  }
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw configError(`${path}: number must be finite`);
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_CONFIG_ARRAY) {
      throw configError(`${path}: array exceeds the ${MAX_CONFIG_ARRAY}-item limit`);
    }
    return value.map((entry, index) =>
      cloneConfigValue(entry, `${path}[${index}]`, state)
    );
  }
  if (isPlainConfigObject(value)) {
    const entries = Object.entries(value);
    if (entries.length > MAX_CONFIG_OBJECT_KEYS) {
      throw configError(
        `${path}: object exceeds the ${MAX_CONFIG_OBJECT_KEYS}-key limit`
      );
    }
    const output: PluginConfigObject = Object.create(null);
    for (const [key, entry] of entries) {
      assertSafeConfigKey(key, `${path}.${key}`);
      Object.defineProperty(output, key, {
        value: cloneConfigValue(entry, `${path}.${key}`, state),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return output;
  }
  throw configError(`${path}: config values must be JSON-compatible`);
}

/**
 * @description Deep-clones and bounds a plugin configuration object
 * @summary Rejects non-JSON values and enforces node, depth, key, array, and
 * string limits before returning an isolated copy.
 * @param {unknown} value - configuration value to clone.
 * @param {string} [label] - label used in validation errors.
 * @return {PluginConfigObject} a bounded deep clone of the configuration.
 * @throws {PluginLoadError} when the value is not a bounded JSON object.
 * @function clonePluginConfig
 */
export function clonePluginConfig(
  value: unknown,
  label = "config"
): PluginConfigObject {
  if (!isPlainConfigObject(value)) {
    throw configError(`${label} must be a JSON object`);
  }
  return cloneConfigValue(value, label, { nodes: 0 }) as PluginConfigObject;
}

/**
 * @description Recursively merges a configuration patch over a base config
 * @param {PluginConfigObject | undefined} base - current configuration.
 * @param {PluginConfigObject | undefined} patch - values to merge over the base.
 * @return {PluginConfigObject} a new merged configuration object.
 * @function mergePluginConfig
 */
export function mergePluginConfig(
  base: PluginConfigObject | undefined,
  patch: PluginConfigObject | undefined
): PluginConfigObject {
  const result = clonePluginConfig(base ?? {});
  for (const [key, value] of Object.entries(patch ?? {})) {
    assertSafeConfigKey(key, `config.${key}`);
    const current = result[key];
    const merged =
      isPlainConfigObject(current) && isPlainConfigObject(value)
        ? mergePluginConfig(current, value)
        : cloneConfigValue(value, `config.${key}`, { nodes: 0 });
    Object.defineProperty(result, key, {
      value: merged,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return result;
}

/**
 * @description Produces a deeply frozen clone of a plugin configuration object
 * @param {PluginConfigObject} value - configuration to clone and freeze.
 * @return {PluginConfigObject} the deeply frozen configuration copy.
 * @function freezePluginConfig
 */
export function freezePluginConfig(value: PluginConfigObject): PluginConfigObject {
  const freeze = (entry: unknown): unknown => {
    if (Array.isArray(entry)) {
      entry.forEach(freeze);
      return Object.freeze(entry);
    }
    if (isPlainConfigObject(entry)) {
      Object.values(entry).forEach(freeze);
      return Object.freeze(entry);
    }
    return entry;
  };
  return freeze(clonePluginConfig(value)) as PluginConfigObject;
}

/**
 * @description Deep-compares two JSON-compatible values
 * @param {unknown} left - first value.
 * @param {unknown} right - second value.
 * @return {boolean} true when both values are structurally equal.
 * @function jsonEqual
 */
export function jsonEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((entry, index) => jsonEqual(entry, right[index]))
    );
  }
  if (isPlainConfigObject(left) && isPlainConfigObject(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) return false;
    return leftKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(right, key) &&
        jsonEqual(left[key], right[key])
    );
  }
  return false;
}

/**
 * @description Lists top-level configuration keys whose values changed
 * @param {PluginConfigObject} previous - configuration before the change.
 * @param {PluginConfigObject} next - configuration after the change.
 * @return {string[]} names of keys added, removed, or modified.
 * @function changedConfigKeys
 */
export function changedConfigKeys(
  previous: PluginConfigObject,
  next: PluginConfigObject
): string[] {
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  const changed: string[] = [];
  for (const key of keys) {
    if (!jsonEqual(previous[key], next[key])) changed.push(key);
  }
  return changed;
}

type SchemaObject = Record<string, unknown>;

function schemaTypes(schema: SchemaObject): string[] {
  const type = schema.type;
  if (typeof type === "string") return [type];
  if (Array.isArray(type)) {
    return type.filter((entry): entry is string => typeof entry === "string");
  }
  return [];
}

function matchesJsonType(value: unknown, type: string): boolean {
  switch (type) {
    case "object":
      return isPlainConfigObject(value);
    case "array":
      return Array.isArray(value);
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "boolean":
      return typeof value === "boolean";
    case "null":
      return value === null;
    default:
      return true;
  }
}

function describeJsonType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number" && !Number.isFinite(value)) return "non-finite number";
  return typeof value;
}

/**
 * @description Validates a plugin configuration against a JSON schema subset
 * @summary Checks JSON bounds plus type, enum, const, required, additional
 * properties, array length, string length/pattern, and numeric range keywords.
 * @param {unknown} schema - optional JSON schema object describing the config.
 * @param {unknown} value - configuration value to validate.
 * @param {string} [label] - root path label used in issue messages.
 * @return {string[]} issue descriptions; empty when the config is valid.
 * @function validatePluginConfig
 */
export function validatePluginConfig(
  schema: unknown,
  value: unknown,
  label = "config"
): string[] {
  const issues: string[] = [];
  const state = { nodes: 0 };
  const rootSchema: SchemaObject = isPlainConfigObject(schema) ? schema : {};

  const push = (path: string, message: string): void => {
    issues.push(`${path}: ${message}`);
  };

  const checkJsonValue = (entry: unknown, path: string, depth: number): void => {
    if (depth > MAX_CONFIG_DEPTH) {
      push(path, `config exceeds the ${MAX_CONFIG_DEPTH}-level depth limit`);
      return;
    }
    state.nodes += 1;
    if (state.nodes > MAX_CONFIG_NODES) {
      if (state.nodes === MAX_CONFIG_NODES + 1) {
        push(path, `config exceeds the ${MAX_CONFIG_NODES}-node limit`);
      }
      return;
    }
    if (entry === null) return;
    if (typeof entry === "string") {
      if (entry.length > MAX_CONFIG_STRING) {
        push(path, `string exceeds the ${MAX_CONFIG_STRING}-character limit`);
      }
      return;
    }
    if (typeof entry === "boolean") return;
    if (typeof entry === "number") {
      if (!Number.isFinite(entry)) push(path, "number must be finite");
      return;
    }
    if (Array.isArray(entry)) {
      if (entry.length > MAX_CONFIG_ARRAY) {
        push(path, `array exceeds the ${MAX_CONFIG_ARRAY}-item limit`);
      }
      entry.forEach((child, index) =>
        checkJsonValue(child, `${path}[${index}]`, depth + 1)
      );
      return;
    }
    if (isPlainConfigObject(entry)) {
      const entries = Object.entries(entry);
      if (entries.length > MAX_CONFIG_OBJECT_KEYS) {
        push(path, `object exceeds the ${MAX_CONFIG_OBJECT_KEYS}-key limit`);
      }
      for (const [key, child] of entries) {
        if (isForbiddenConfigKey(key)) {
          push(`${path}.${key}`, `key "${key}" is not allowed`);
          continue;
        }
        checkJsonValue(child, `${path}.${key}`, depth + 1);
      }
      return;
    }
    push(path, `config values must be JSON-compatible (received ${describeJsonType(entry)})`);
  };

  const visit = (
    entry: unknown,
    schemaValue: unknown,
    path: string,
    depth: number
  ): void => {
    if (depth > MAX_CONFIG_DEPTH) {
      push(path, `config exceeds the ${MAX_CONFIG_DEPTH}-level depth limit`);
      return;
    }
    const localSchema: SchemaObject = isPlainConfigObject(schemaValue)
      ? schemaValue
      : {};
    checkJsonValue(entry, path, depth);

    const types = schemaTypes(localSchema);
    if (types.length && !types.some((type) => matchesJsonType(entry, type))) {
      push(
        path,
        `expected type ${types.join("|")}, received ${describeJsonType(entry)}`
      );
      return;
    }

    if (Array.isArray(localSchema.enum)) {
      if (!localSchema.enum.some((candidate) => jsonEqual(candidate, entry))) {
        push(path, `must be one of the allowed enum values`);
      }
    }
    if (Object.prototype.hasOwnProperty.call(localSchema, "const")) {
      if (!jsonEqual(localSchema.const, entry)) {
        push(path, `must equal the declared const value`);
      }
    }

    if (isPlainConfigObject(entry)) {
      const properties = isPlainConfigObject(localSchema.properties)
        ? localSchema.properties
        : undefined;
      const required = Array.isArray(localSchema.required)
        ? localSchema.required.filter((key): key is string => typeof key === "string")
        : [];
      for (const key of required) {
        if (!Object.prototype.hasOwnProperty.call(entry, key)) {
          push(`${path}.${key}`, "is required");
        }
      }
      const additional = localSchema.additionalProperties;
      const additionalSchema = isPlainConfigObject(additional) ? additional : undefined;
      for (const [key, child] of Object.entries(entry)) {
        const childPath = `${path}.${key}`;
        if (isForbiddenConfigKey(key)) {
          push(childPath, `key "${key}" is not allowed`);
          continue;
        }
        if (properties && Object.prototype.hasOwnProperty.call(properties, key)) {
          visit(child, properties[key], childPath, depth + 1);
          continue;
        }
        if (additionalSchema) {
          visit(child, additionalSchema, childPath, depth + 1);
          continue;
        }
        if (additional === true) continue;
        if (additional === false || properties !== undefined) {
          push(childPath, "unknown config key");
        }
      }
    }

    if (Array.isArray(entry)) {
      if (
        typeof localSchema.minItems === "number" &&
        entry.length < localSchema.minItems
      ) {
        push(path, `must contain at least ${localSchema.minItems} item(s)`);
      }
      if (
        typeof localSchema.maxItems === "number" &&
        entry.length > localSchema.maxItems
      ) {
        push(path, `must contain at most ${localSchema.maxItems} item(s)`);
      }
      if (localSchema.items !== undefined) {
        entry.forEach((child, index) =>
          visit(child, localSchema.items, `${path}[${index}]`, depth + 1)
        );
      }
    }

    if (typeof entry === "string") {
      if (
        typeof localSchema.minLength === "number" &&
        entry.length < localSchema.minLength
      ) {
        push(path, `must be at least ${localSchema.minLength} character(s)`);
      }
      if (
        typeof localSchema.maxLength === "number" &&
        entry.length > localSchema.maxLength
      ) {
        push(path, `must be at most ${localSchema.maxLength} character(s)`);
      }
      if (typeof localSchema.pattern === "string") {
        if (localSchema.pattern.length > MAX_PATTERN_LENGTH) {
          push(path, "schema pattern is too long");
        } else {
          try {
            const pattern = new RegExp(localSchema.pattern);
            if (!pattern.test(entry)) {
              push(path, `must match pattern ${localSchema.pattern}`);
            }
          } catch {
            push(path, "schema pattern is invalid");
          }
        }
      }
    }

    if (typeof entry === "number") {
      if (
        typeof localSchema.minimum === "number" &&
        entry < localSchema.minimum
      ) {
        push(path, `must be >= ${localSchema.minimum}`);
      }
      if (
        typeof localSchema.maximum === "number" &&
        entry > localSchema.maximum
      ) {
        push(path, `must be <= ${localSchema.maximum}`);
      }
      if (
        typeof localSchema.exclusiveMinimum === "number" &&
        entry <= localSchema.exclusiveMinimum
      ) {
        push(path, `must be > ${localSchema.exclusiveMinimum}`);
      }
      if (
        typeof localSchema.exclusiveMaximum === "number" &&
        entry >= localSchema.exclusiveMaximum
      ) {
        push(path, `must be < ${localSchema.exclusiveMaximum}`);
      }
    }
  };

  if (!isPlainConfigObject(schema) && schema !== undefined) {
    push(label, "config schema must be a JSON object");
  }
  visit(value, rootSchema, label, 0);
  return issues;
}
