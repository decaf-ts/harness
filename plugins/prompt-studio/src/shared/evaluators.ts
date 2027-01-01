/**
 * @module harness-prompt-studio/shared/evaluators
 * @description Evaluator kinds, configuration unions, validation and word rules of Prompt Studio.
 * @summary Every kind of the evaluator picker is declared here with its configuration shape
 * (door 2 of spec 5): text, length, number, regex, schema, judge (LLM), boolean, json, format,
 * time, cost and external. The same validation serves the routes and the screen; the rule in
 * words is derived from the stored configuration.
 */
import { PromptStudioValidationError } from "./errors.js";

/** The twelve kinds the picker offers (Code arrives with spec 7). */
export const PROMPT_STUDIO_EVALUATOR_KINDS = [
  "length",
  "regex",
  "boolean",
  "text",
  "number",
  "json",
  "format",
  "judge",
  "time",
  "external",
  "schema",
  "cost",
] as const;

export type PromptStudioEvaluatorKind = (typeof PROMPT_STUDIO_EVALUATOR_KINDS)[number];

export type PromptStudioBoundOp = ">" | ">=" | "<" | "<=";
export type PromptStudioLengthUnit = "tokens" | "chars" | "words";
export type PromptStudioFormat = "yaml" | "xml" | "email" | "url" | "uuid" | "date";
export type PromptStudioJsonRoot = "any" | "object" | "array";
export type PromptStudioTextMode = "contains" | "equals" | "startsWith" | "endsWith";
export type PromptStudioTimeUnit = "ms" | "s";

export interface PromptStudioTextConfig {
  negate: boolean;
  mode: PromptStudioTextMode;
  caseSensitive: boolean;
  text: string;
}

export interface PromptStudioLengthBound {
  op: ">" | ">=";
  value: number;
  unit: PromptStudioLengthUnit;
}

export interface PromptStudioLengthMaxBound {
  op: "<" | "<=";
  value: number;
  unit: PromptStudioLengthUnit;
}

export interface PromptStudioLengthExact {
  value: number;
  unit: PromptStudioLengthUnit;
}

export interface PromptStudioLengthConfig {
  min?: PromptStudioLengthBound;
  max?: PromptStudioLengthMaxBound;
  exact?: PromptStudioLengthExact;
}

export interface PromptStudioNumberBound {
  op: PromptStudioBoundOp;
  value: number;
}

export interface PromptStudioNumberConfig {
  value?: number;
  min?: { op: ">" | ">="; value: number };
  max?: { op: "<" | "<="; value: number };
}

export interface PromptStudioRegexConfig {
  pattern: string;
  negate: boolean;
}

export interface PromptStudioSchemaConfig {
  requiredKeys: string[];
}

export interface PromptStudioRubricCriterion {
  criterion: string;
  weight: number;
}

export interface PromptStudioJudgeConfig {
  provider: string;
  model: string;
  rubric: PromptStudioRubricCriterion[];
  threshold: number;
}

export interface PromptStudioBooleanConfig {
  expected?: boolean;
}

export interface PromptStudioJsonConfig {
  rootType: PromptStudioJsonRoot;
}

export interface PromptStudioFormatConfig {
  format: PromptStudioFormat;
}

export interface PromptStudioTimeConfig {
  max: { op: "<" | "<="; value: number };
  min?: { op: ">" | ">="; value: number };
  unit: PromptStudioTimeUnit;
}

export interface PromptStudioCostConfig {
  max: { op: "<" | "<="; value: number };
  currency: string;
}

export interface PromptStudioExternalConfig {
  url: string;
  timeoutSeconds: number;
}

export type PromptStudioEvaluatorConfig =
  | PromptStudioTextConfig
  | PromptStudioLengthConfig
  | PromptStudioNumberConfig
  | PromptStudioRegexConfig
  | PromptStudioSchemaConfig
  | PromptStudioJudgeConfig
  | PromptStudioBooleanConfig
  | PromptStudioJsonConfig
  | PromptStudioFormatConfig
  | PromptStudioTimeConfig
  | PromptStudioCostConfig
  | PromptStudioExternalConfig;

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function rejectExtra(
  source: Record<string, unknown>,
  allowed: readonly string[],
  kind: string
): void {
  for (const key of Object.keys(source)) {
    if (!allowed.includes(key)) {
      throw new PromptStudioValidationError(
        `The ${kind} config does not take "${key}"`
      );
    }
  }
}

function finiteNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new PromptStudioValidationError(`${field} must be a finite number`);
  }
  return value;
}

function nonNegativeNumber(value: unknown, field: string): number {
  const number = finiteNumber(value, field);
  if (number < 0) {
    throw new PromptStudioValidationError(`${field} must not be negative`);
  }
  return number;
}

function booleanOf(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") {
    throw new PromptStudioValidationError(`${field} must be a boolean`);
  }
  return value;
}

function stringOf(value: unknown, field: string, allowEmpty = false): string {
  if (typeof value !== "string") {
    throw new PromptStudioValidationError(`${field} must be a string`);
  }
  if (!allowEmpty && !value['trim']().length) {
    throw new PromptStudioValidationError(`${field} must not be blank`);
  }
  return value;
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string
): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    throw new PromptStudioValidationError(
      `${field} must be one of ${allowed.join(", ")}`
    );
  }
  return value as T;
}

function unitOf(value: unknown, field: string): PromptStudioLengthUnit {
  return oneOf(value, ["tokens", "chars", "words"] as const, field);
}

function lengthBound(value: unknown, ops: readonly string[], field: string) {
  if (!isObject(value)) {
    throw new PromptStudioValidationError(`${field} must be an object`);
  }
  rejectExtra(value, ["op", "value", "unit"], field);
  return {
    op: oneOf(value['op'], ops, `${field}.op`),
    value: nonNegativeNumber(value['value'], `${field}.value`),
    unit: unitOf(value['unit'], `${field}.unit`),
  };
}

function lengthExact(value: unknown, field: string) {
  if (!isObject(value)) {
    throw new PromptStudioValidationError(`${field} must be an object`);
  }
  rejectExtra(value, ["value", "unit"], field);
  return {
    value: nonNegativeNumber(value['value'], `${field}.value`),
    unit: unitOf(value['unit'], `${field}.unit`),
  };
}

function numberBound(value: unknown, ops: readonly string[], field: string) {
  if (!isObject(value)) {
    throw new PromptStudioValidationError(`${field} must be an object`);
  }
  rejectExtra(value, ["op", "value"], field);
  return {
    op: oneOf(value['op'], ops, `${field}.op`),
    value: finiteNumber(value['value'], `${field}.value`),
  };
}

/**
 * @description Whether a value names one of the twelve evaluator kinds
 * @param {unknown} value - the value to check.
 * @return {boolean} true for a known kind.
 * @function isPromptStudioEvaluatorKind
 */
export function isPromptStudioEvaluatorKind(
  value: unknown
): value is PromptStudioEvaluatorKind {
  return (
    typeof value === "string" &&
    (PROMPT_STUDIO_EVALUATOR_KINDS as readonly string[]).includes(value)
  );
}

/**
 * @description Validate and copy the configuration of one evaluator kind
 * @summary Every kind accepts only its own fields (door 2); an unknown field, a missing value, a
 * wrong type, an out-of-range value or a non-integer external timeout outside 1 to 30 answers
 * `400` (`PromptStudioValidationError`).
 * @param {string} kind - the evaluator kind.
 * @param {unknown} value - the configuration to validate.
 * @return {PromptStudioEvaluatorConfig} the validated, copied configuration.
 * @throws {PromptStudioValidationError} when the kind is unknown or the config does not match it.
 * @function validateEvaluatorConfig
 */
export function validateEvaluatorConfig(
  kind: string,
  value: unknown
): PromptStudioEvaluatorConfig {
  if (!isPromptStudioEvaluatorKind(kind)) {
    throw new PromptStudioValidationError(`Unknown evaluator kind "${String(kind)}"`);
  }
  if (!isObject(value)) {
    throw new PromptStudioValidationError("config must be an object");
  }
  switch (kind) {
    case "text": {
      rejectExtra(value, ["negate", "mode", "caseSensitive", "text"], kind);
      return {
        negate: booleanOf(value['negate'], "config.negate"),
        mode: oneOf(
          value['mode'],
          ["contains", "equals", "startsWith", "endsWith"] as const,
          "config.mode"
        ),
        caseSensitive: booleanOf(value['caseSensitive'], "config.caseSensitive"),
        text: stringOf(value['text'], "config.text", true),
      };
    }
    case "length": {
      rejectExtra(value, ["min", "max", "exact"], kind);
      const out: Record<string, unknown> = {};
      if (value['min'] !== undefined) {
        out["min"] = lengthBound(value['min'], [">", ">="], "config.min");
      }
      if (value['max'] !== undefined) {
        out["max"] = lengthBound(value['max'], ["<", "<="], "config.max");
      }
      if (value['exact'] !== undefined) {
        out["exact"] = lengthExact(value['exact'], "config.exact");
      }
      if (!Object.keys(out).length) {
        throw new PromptStudioValidationError(
          "A length config needs min, max or exact"
        );
      }
      return out as unknown as PromptStudioLengthConfig;
    }
    case "number": {
      rejectExtra(value, ["value", "min", "max"], kind);
      const out: Record<string, unknown> = {};
      if (value['value'] !== undefined) out["value"] = finiteNumber(value['value'], "config.value");
      if (value['min'] !== undefined) {
        out["min"] = numberBound(value['min'], [">", ">="], "config.min");
      }
      if (value['max'] !== undefined) {
        out["max"] = numberBound(value['max'], ["<", "<="], "config.max");
      }
      if (!Object.keys(out).length) {
        throw new PromptStudioValidationError(
          "A number config needs value, min or max"
        );
      }
      return out as unknown as PromptStudioNumberConfig;
    }
    case "regex": {
      rejectExtra(value, ["pattern", "negate"], kind);
      const pattern = stringOf(value['pattern'], "config.pattern");
      return {
        pattern,
        negate: booleanOf(value['negate'], "config.negate"),
      };
    }
    case "schema": {
      rejectExtra(value, ["requiredKeys"], kind);
      if (!Array.isArray(value['requiredKeys'])) {
        throw new PromptStudioValidationError("config.requiredKeys must be an array");
      }
      const requiredKeys = value['requiredKeys']['map']((key, index) =>
        stringOf(key, `config.requiredKeys[${index}]`)
      );
      return { requiredKeys };
    }
    case "judge": {
      rejectExtra(value, ["provider", "model", "rubric", "threshold"], kind);
      if (!Array.isArray(value['rubric']) || !value['rubric']['length']) {
        throw new PromptStudioValidationError(
          "config.rubric must be a non-empty array of criteria"
        );
      }
      const rubric = value['rubric']['map']((entry, index) => {
        if (!isObject(entry)) {
          throw new PromptStudioValidationError(
            `config.rubric[${index}] must be an object`
          );
        }
        rejectExtra(entry, ["criterion", "weight"], `rubric[${index}]`);
        const weight = finiteNumber(entry['weight'], `config.rubric[${index}].weight`);
        if (weight <= 0) {
          throw new PromptStudioValidationError(
            `config.rubric[${index}].weight must be greater than 0`
          );
        }
        return {
          criterion: stringOf(entry['criterion'], `config.rubric[${index}].criterion`),
          weight,
        };
      });
      const threshold = finiteNumber(value['threshold'], "config.threshold");
      if (threshold < 1 || threshold > 5) {
        throw new PromptStudioValidationError("config.threshold must be from 1 to 5");
      }
      return {
        provider: stringOf(value['provider'], "config.provider"),
        model: stringOf(value['model'], "config.model"),
        rubric,
        threshold,
      };
    }
    case "boolean": {
      rejectExtra(value, ["expected"], kind);
      if (value['expected'] !== undefined && typeof value['expected'] !== "boolean") {
        throw new PromptStudioValidationError("config.expected must be a boolean");
      }
      return value['expected'] === undefined ? {} : { expected: value['expected'] };
    }
    case "json": {
      rejectExtra(value, ["rootType"], kind);
      return {
        rootType: oneOf(value['rootType'], ["any", "object", "array"] as const, "config.rootType"),
      };
    }
    case "format": {
      rejectExtra(value, ["format"], kind);
      return {
        format: oneOf(
          value['format'],
          ["yaml", "xml", "email", "url", "uuid", "date"] as const,
          "config.format"
        ),
      };
    }
    case "time": {
      rejectExtra(value, ["max", "min", "unit"], kind);
      const unit = oneOf(value['unit'], ["ms", "s"] as const, "config.unit");
      if (!isObject(value['max'])) {
        throw new PromptStudioValidationError("config.max must be an object");
      }
      rejectExtra(value['max'], ["op", "value"], "config.max");
      const max = {
        op: oneOf(value['max']['op'], ["<", "<="] as const, "config.max.op"),
        value: nonNegativeNumber(value['max']['value'], "config.max.value"),
      };
      let min: { op: ">" | ">="; value: number } | undefined;
      if (value['min'] !== undefined) {
        if (!isObject(value['min'])) {
          throw new PromptStudioValidationError("config.min must be an object");
        }
        rejectExtra(value['min'], ["op", "value"], "config.min");
        min = {
          op: oneOf(value['min']['op'], [">", ">="] as const, "config.min.op"),
          value: nonNegativeNumber(value['min']['value'], "config.min.value"),
        };
      }
      return { max, ...(min ? { min } : {}), unit };
    }
    case "cost": {
      rejectExtra(value, ["max", "currency"], kind);
      if (!isObject(value['max'])) {
        throw new PromptStudioValidationError("config.max must be an object");
      }
      rejectExtra(value['max'], ["op", "value"], "config.max");
      return {
        max: {
          op: oneOf(value['max']['op'], ["<", "<="] as const, "config.max.op"),
          value: nonNegativeNumber(value['max']['value'], "config.max.value"),
        },
        currency: stringOf(value['currency'], "config.currency").trim().toUpperCase(),
      };
    }
    case "external": {
      rejectExtra(value, ["url", "timeoutSeconds"], kind);
      const timeoutSeconds = finiteNumber(
        value['timeoutSeconds'],
        "config.timeoutSeconds"
      );
      if (timeoutSeconds < 1 || timeoutSeconds > 30) {
        throw new PromptStudioValidationError(
          "config.timeoutSeconds must be from 1 to 30"
        );
      }
      return {
        url: stringOf(value['url'], "config.url"),
        timeoutSeconds,
      };
    }
    default:
      throw new PromptStudioValidationError(`Unknown evaluator kind "${String(kind)}"`);
  }
}

/**
 * @description Read the stored configuration text of an evaluator version
 * @param {string} kind - the evaluator kind.
 * @param {string} body - the version body (JSON).
 * @return {PromptStudioEvaluatorConfig | undefined} the validated config, or `undefined` when
 * the stored body is not valid JSON or does not match the kind.
 * @function readEvaluatorConfig
 */
export function readEvaluatorConfig(
  kind: string,
  body: string
): PromptStudioEvaluatorConfig | undefined {
  try {
    return validateEvaluatorConfig(kind, JSON.parse(body || "null"));
  } catch {
    return undefined;
  }
}

function cmp(value: number, op: string, bound: number): boolean {
  switch (op) {
    case ">":
      return value > bound;
    case ">=":
      return value >= bound;
    case "<":
      return value < bound;
    case "<=":
      return value <= bound;
    default:
      return false;
  }
}

/**
 * @description One-line rule of an evaluator in words
 * @summary Derived from the stored configuration, so a frozen result keeps its rule after the
 * evaluator is deleted or edited.
 * @param {string} kind - the evaluator kind.
 * @param {unknown} config - the stored configuration.
 * @return {string} the rule in words.
 * @function evaluatorRule
 */
export function evaluatorRule(kind: string, config: unknown): string {
  const cfg = (isObject(config) ? config : {}) as Record<string, any>;
  switch (kind) {
    case "text": {
      const mode =
        cfg['mode'] === "equals"
          ? "equals"
          : cfg['mode'] === "startsWith"
            ? "starts with"
            : cfg['mode'] === "endsWith"
              ? "ends with"
              : "contains";
      const caseText = cfg['caseSensitive'] === false ? " (case insensitive)" : "";
      const negate = cfg['negate'] === true ? "does not " : "";
      return `${negate}${mode} "${String(cfg['text'] ?? "")}"${caseText}`;
    }
    case "length": {
      const parts: string[] = [];
      if (cfg['min']) parts.push(`${cfg['min']['unit']} ${cfg['min']['op']} ${cfg['min']['value']}`);
      if (cfg['max']) parts.push(`${cfg['max']['unit']} ${cfg['max']['op']} ${cfg['max']['value']}`);
      if (cfg['exact']) parts.push(`${cfg['exact']['value']} ${cfg['exact']['unit']}`);
      return parts.join(", ") || "length";
    }
    case "number": {
      const parts: string[] = [];
      if (cfg['value'] !== undefined) parts.push(`equals ${cfg['value']}`);
      if (cfg['min']) parts.push(`${cfg['min']['op']} ${cfg['min']['value']}`);
      if (cfg['max']) parts.push(`${cfg['max']['op']} ${cfg['max']['value']}`);
      return parts.join(" and ") || "number";
    }
    case "regex":
      return `${cfg['negate'] ? "does not match" : "matches"} /${String(cfg['pattern'] ?? "")}/`;
    case "schema":
      return `JSON object with keys: ${(cfg['requiredKeys'] ?? []).join(", ") || "(any)"}`;
    case "judge":
      return `LLM judges ${(cfg['rubric'] ?? []).length} ${
        (cfg['rubric'] ?? []).length === 1 ? "criterion" : "criteria"
      } (threshold ${cfg['threshold'] ?? 4})`;
    case "boolean":
      return cfg['expected'] === undefined
        ? "true or false"
        : `equals ${String(cfg['expected'])}`;
    case "json":
      return cfg['rootType'] === "any" ? "valid JSON" : `valid JSON ${cfg['rootType']}`;
    case "format":
      return `valid ${String(cfg['format'] ?? "").toUpperCase()}`;
    case "time":
      return `${cfg['min'] ? `time ${cfg['min']['op']} ${cfg['min']['value']} ${cfg['unit']}, ` : ""}time ${cfg['max']?.op ?? "<"} ${cfg['max']?.value ?? ""} ${cfg['unit'] ?? ""}`;
    case "cost":
      return `cost ${cfg['max']?.op ?? "<="} ${cfg['max']?.value ?? ""} ${cfg['currency'] ?? ""}`.trim();
    case "external":
      return `POST to ${String(cfg['url'] ?? "")}`;
    default:
      return String(kind);
  }
}

/**
 * @description Deep copy of an evaluator config for freezing on a completion result
 * @param {unknown} config - the config to copy.
 * @return {unknown} the copied config.
 * @function cloneEvaluatorConfig
 */
export function cloneEvaluatorConfig(config: unknown): unknown {
  return config === undefined ? undefined : JSON.parse(JSON.stringify(config));
}

/** Re-exported comparison for the scoring rules. */
export { cmp as compareEvaluatorBound };
