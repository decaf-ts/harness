/**
 * @module harness-prompt-studio/shared/evaluators
 * @description Evaluator kinds, configuration unions, validation and word rules of Prompt Studio.
 * @summary Every kind of the evaluator picker is declared here with its configuration shape
 * (door 2 of spec 5 and spec 7): text, length, number, regex, schema, judge (LLM), boolean, json,
 * format, time, cost, external and code. The same validation serves the routes and the screen;
 * the rule in words is derived from the stored configuration. A code evaluator stores the body
 * of `function evaluate({ output, variables, sent })` in `code` (door 1 of spec 7); parsing it
 * happens in the backend, which owns the JavaScript parser.
 */
import { PromptStudioValidationError } from "./errors.js";

/** The thirteen kinds the picker offers, in picker order. */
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
  "code",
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

export interface PromptStudioCodeConfig {
  /** Body of `function evaluate({ output, variables, sent })`. */
  code: string;
}

/** Longest code body a code evaluator accepts (characters). */
export const PROMPT_STUDIO_CODE_MAX_CHARS = 20000;

/** Starting example of a code evaluator: the signature shown as a comment and a simple body. */
export const PROMPT_STUDIO_CODE_EVALUATOR_EXAMPLE = [
  "// Runs as: function evaluate({ output, variables, sent }) { <this code> }",
  "// Return true or false, or { passed, score, reason }.",
  "const trimmed = String(output ?? '').trim();",
  "return trimmed.length > 0;",
].join("\n");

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
  | PromptStudioExternalConfig
  | PromptStudioCodeConfig;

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
 * @description Whether a value names one of the thirteen evaluator kinds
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
    case "code": {
      rejectExtra(value, ["code"], kind);
      const code = stringOf(value['code'], "config.code", true);
      if (code.length > PROMPT_STUDIO_CODE_MAX_CHARS) {
        throw new PromptStudioValidationError(
          `config.code must be at most ${PROMPT_STUDIO_CODE_MAX_CHARS} characters`
        );
      }
      return { code };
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
 * @description Translate function used by {@link evaluatorRule} for a localized rule line
 * @summary Receives an i18n key and its parameters; `undefined` keeps the English fallback.
 * @callback EvaluatorRuleTranslator
 * @param {string} key - the i18n key (`harness.promptStudio.evaluators.rules.*`).
 * @param {Record<string, string | number>} [params] - interpolation parameters.
 * @return {string} the translated text.
 */
export type EvaluatorRuleTranslator = (
  key: string,
  params?: Record<string, string | number>
) => string;

const RULE_KEY_PREFIX = "harness.promptStudio.evaluators.rules.";
const UNIT_KEY_PREFIX = "harness.promptStudio.evaluators.options.units.";
const TIME_UNIT_KEY_PREFIX = "harness.promptStudio.evaluators.options.timeUnits.";

function ruleTemplate(
  template: string,
  params: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
  );
}

/**
 * @description One-line rule of an evaluator in words
 * @summary Derived from the stored configuration, so a frozen result keeps its rule after the
 * evaluator is deleted or edited. Without a translator the line is English; with
 * {@link EvaluatorRuleTranslator} every wording comes from the `harness.promptStudio.evaluators.rules`
 * keys (negated text modes have their own grammar) and the unit names from
 * `harness.promptStudio.evaluators.options.units`.
 * @param {string} kind - the evaluator kind.
 * @param {unknown} config - the stored configuration.
 * @param {EvaluatorRuleTranslator} [translate] - optional translator of the caller's language.
 * @return {string} the rule in words.
 * @function evaluatorRule
 */
export function evaluatorRule(
  kind: string,
  config: unknown,
  translate?: EvaluatorRuleTranslator
): string {
  const cfg = (isObject(config) ? config : {}) as Record<string, any>;
  const text = (
    name: string,
    fallback: string,
    params: Record<string, string | number> = {}
  ): string =>
    translate
      ? translate(`${RULE_KEY_PREFIX}${name}`, params)
      : ruleTemplate(fallback, params);
  const unitText = (unit: unknown, prefix = UNIT_KEY_PREFIX): string => {
    const value = String(unit ?? "");
    return translate ? translate(`${prefix}${value}`, {}) : value;
  };
  switch (kind) {
    case "text": {
      const mode =
        cfg['mode'] === "equals"
          ? "equals"
          : cfg['mode'] === "startsWith"
            ? "startsWith"
            : cfg['mode'] === "endsWith"
              ? "endsWith"
              : "contains";
      const negate = cfg['negate'] === true;
      const value = String(cfg['text'] ?? "");
      const names: Record<string, [string, string]> = {
        contains: ["text.contains", 'contains "{text}"'],
        equals: ["text.equals", 'equals "{text}"'],
        startsWith: ["text.startsWith", 'starts with "{text}"'],
        endsWith: ["text.endsWith", 'ends with "{text}"'],
      };
      const negated: Record<string, [string, string]> = {
        contains: ["text.notContains", 'does not contain "{text}"'],
        equals: ["text.notEquals", 'does not equal "{text}"'],
        startsWith: ["text.notStartsWith", 'does not start with "{text}"'],
        endsWith: ["text.notEndsWith", 'does not end with "{text}"'],
      };
      const [key, fallback] = (negate ? negated : names)[mode];
      const caseText =
        cfg['caseSensitive'] === false
          ? text("caseInsensitive", " (case insensitive)")
          : "";
      return `${text(key, fallback, { text: value })}${caseText}`;
    }
    case "length": {
      const parts: string[] = [];
      if (cfg['min']) {
        parts.push(
          text("lengthMin", "{unit} {op} {value}", {
            unit: unitText(cfg['min']['unit']),
            op: cfg['min']['op'],
            value: cfg['min']['value'],
          })
        );
      }
      if (cfg['max']) {
        parts.push(
          text("lengthMin", "{unit} {op} {value}", {
            unit: unitText(cfg['max']['unit']),
            op: cfg['max']['op'],
            value: cfg['max']['value'],
          })
        );
      }
      if (cfg['exact']) {
        parts.push(
          text("lengthExact", "{value} {unit}", {
            value: cfg['exact']['value'],
            unit: unitText(cfg['exact']['unit']),
          })
        );
      }
      return parts.join(", ") || "length";
    }
    case "number": {
      const parts: string[] = [];
      if (cfg['value'] !== undefined) {
        parts.push(text("numberValue", "equals {value}", { value: cfg['value'] }));
      }
      if (cfg['min']) {
        parts.push(
          text("numberBound", "{op} {value}", {
            op: cfg['min']['op'],
            value: cfg['min']['value'],
          })
        );
      }
      if (cfg['max']) {
        parts.push(
          text("numberBound", "{op} {value}", {
            op: cfg['max']['op'],
            value: cfg['max']['value'],
          })
        );
      }
      return parts.join(` ${text("and", "and")} `) || "number";
    }
    case "regex": {
      const pattern = String(cfg['pattern'] ?? "");
      return cfg['negate']
        ? text("regexNegate", "does not match /{pattern}/", { pattern })
        : text("regex", "matches /{pattern}/", { pattern });
    }
    case "schema": {
      const keys = (cfg['requiredKeys'] ?? []).join(", ");
      return text("schema", "JSON object with keys: {keys}", {
        keys: keys || text("anyKeys", "(any)"),
      });
    }
    case "judge": {
      const count = (cfg['rubric'] ?? []).length;
      const threshold = cfg['threshold'] ?? 4;
      return count === 1
        ? text("judgeOne", "LLM judges 1 criterion (threshold {threshold})", { threshold })
        : text(
            "judgeMany",
            "LLM judges {count} criteria (threshold {threshold})",
            { count, threshold }
          );
    }
    case "boolean":
      return cfg['expected'] === undefined
        ? text("booleanAny", "true or false")
        : text("booleanEquals", "equals {value}", { value: String(cfg['expected']) });
    case "json": {
      const root = cfg['rootType'];
      if (root === "any") return text("jsonAny", "valid JSON");
      if (root === "object") return text("jsonObject", "valid JSON object");
      if (root === "array") return text("jsonArray", "valid JSON array");
      return text("jsonRoot", "valid JSON {rootType}", { rootType: String(root ?? "") });
    }
    case "format":
      return text("format", "valid {format}", {
        format: String(cfg['format'] ?? "").toUpperCase(),
      });
    case "time": {
      const unit = unitText(cfg['unit'], TIME_UNIT_KEY_PREFIX);
      const parts: string[] = [];
      if (cfg['min']) {
        parts.push(
          text("time", "time {op} {value} {unit}", {
            op: cfg['min']['op'],
            value: cfg['min']['value'],
            unit,
          })
        );
      }
      parts.push(
        text("time", "time {op} {value} {unit}", {
          op: cfg['max']?.op ?? "<",
          value: cfg['max']?.value ?? "",
          unit,
        })
      );
      return parts.join(", ");
    }
    case "cost":
      return text("cost", "cost {op} {value} {currency}", {
        op: cfg['max']?.op ?? "<=",
        value: cfg['max']?.value ?? "",
        currency: cfg['currency'] ?? "",
      }).trim();
    case "external":
      return text("external", "POST to {url}", { url: String(cfg['url'] ?? "") });
    case "code":
      return text("code", "JavaScript check");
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
