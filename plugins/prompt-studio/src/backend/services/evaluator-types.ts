/**
 * @module harness-prompt-studio/backend/services/evaluator-types
 * @description Scoring rules of the Prompt Studio evaluator kinds
 * @summary Text, length, number, boolean, JSON, format, time and cost are pure functions of the
 * plugin. Regex, schema and the LLM judge go through `EvalService.scoreOutput`
 * (`Service.get("harness-evals")`) so the core regex guard, the bounded worker and the judge
 * prompt and parser have one owner. External goes through {@link runExternalEvaluator}. Code
 * goes through `CodeEvaluatorRunner` (`harness-code-evaluator-runner`), the sandboxed runner of
 * door 1 of spec 7. A check that cannot run answers `error`, never `failed`.
 */
import { Service } from "@decaf-ts/core";
import { XMLValidator } from "fast-xml-parser";
import { parse as parseYaml } from "yaml";
import { PROMPT_STUDIO_CODE_RUNNER_SERVICE } from "../../shared/constants.js";
import type {
  PromptStudioBooleanConfig,
  PromptStudioCodeConfig,
  PromptStudioCostConfig,
  PromptStudioEvaluatorConfig,
  PromptStudioExternalConfig,
  PromptStudioFormatConfig,
  PromptStudioJsonConfig,
  PromptStudioLengthConfig,
  PromptStudioNumberConfig,
  PromptStudioRegexConfig,
  PromptStudioSchemaConfig,
  PromptStudioTextConfig,
  PromptStudioTimeConfig,
} from "../../shared/evaluators.js";
import { promptStudioTokenCount } from "../../shared/tokens.js";
import type { CodeEvaluatorRunner } from "./CodeEvaluatorRunner.js";
import { runExternalEvaluator } from "./ExternalEvaluatorClient.js";

/** Outcome of one evaluator check. */
export interface EvaluatorOutcome {
  status: "passed" | "failed" | "error";
  reason?: string;
  score?: number;
}

/** Completion fields the evaluator kinds read. */
export interface EvaluatorInput {
  output?: string;
  durationMs?: number;
  cost?: number;
  currency?: string;
  priceKnown?: boolean;
  projectId?: string;
  sent?: unknown;
  variables?: unknown;
}

function outcome(passed: boolean, reason?: string): EvaluatorOutcome {
  return passed
    ? { status: "passed" }
    : { status: "failed", ...(reason ? { reason } : {}) };
}

function compare(value: number, op: string, bound: number): boolean {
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
 * @description Apply a text check to the whole output
 * @param {PromptStudioTextConfig} config - mode, case sensitivity, negate and text.
 * @param {string} output - the completion output.
 * @return {EvaluatorOutcome} passed or failed.
 * @function evaluateText
 */
export function evaluateText(
  config: PromptStudioTextConfig,
  output: string
): EvaluatorOutcome {
  const actual = String(output ?? "");
  const needle = String(config.text ?? "");
  const haystack = config.caseSensitive ? actual : actual.toLowerCase();
  const wanted = config.caseSensitive ? needle : needle.toLowerCase();
  let matched: boolean;
  switch (config.mode) {
    case "equals":
      matched = haystack === wanted;
      break;
    case "startsWith":
      matched = haystack.startsWith(wanted);
      break;
    case "endsWith":
      matched = haystack.endsWith(wanted);
      break;
    default:
      matched = haystack.includes(wanted);
  }
  const passed = config.negate ? !matched : matched;
  return outcome(
    passed,
    config.negate
      ? `output ${config.mode === "equals" ? "equals" : `matches "${needle}"`}`
      : `output does not ${config.mode === "equals" ? "equal" : "match"} "${needle}"`
  );
}

function lengthOf(text: string, unit: string): number {
  switch (unit) {
    case "chars":
      return text.length;
    case "words":
      return text.trim().length ? text.trim().split(/\s+/).length : 0;
    default:
      return promptStudioTokenCount(text);
  }
}

/**
 * @description Apply a length check; every bound is compared in its own unit
 * @summary Words split on white space and tokens count through the shared 4-characters estimator.
 * @param {PromptStudioLengthConfig} config - min, max or exact bounds.
 * @param {string} output - the completion output.
 * @return {EvaluatorOutcome} passed or failed.
 * @function evaluateLength
 */
export function evaluateLength(
  config: PromptStudioLengthConfig,
  output: string
): EvaluatorOutcome {
  const text = String(output ?? "");
  const failures: string[] = [];
  if (config.min) {
    const count = lengthOf(text, config.min.unit);
    if (!compare(count, config.min.op, config.min.value)) {
      failures.push(
        `${count} ${config.min.unit} is not ${config.min.op} ${config.min.value}`
      );
    }
  }
  if (config.max) {
    const count = lengthOf(text, config.max.unit);
    if (!compare(count, config.max.op, config.max.value)) {
      failures.push(
        `${count} ${config.max.unit} is not ${config.max.op} ${config.max.value}`
      );
    }
  }
  if (config.exact) {
    const count = lengthOf(text, config.exact.unit);
    if (count !== config.exact.value) {
      failures.push(
        `${count} ${config.exact.unit} is not ${config.exact.value}`
      );
    }
  }
  return outcome(!failures.length, failures.join("; "));
}

/**
 * @description Apply a number check
 * @summary The trimmed output must be one number with `.` as decimal mark; otherwise the reason
 * says it is not a number. Bounds then compare against that number.
 * @param {PromptStudioNumberConfig} config - value, min or max.
 * @param {string} output - the completion output.
 * @return {EvaluatorOutcome} passed, failed or error.
 * @function evaluateNumber
 */
export function evaluateNumber(
  config: PromptStudioNumberConfig,
  output: string
): EvaluatorOutcome {
  const trimmed = String(output ?? "").trim();
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) {
    return outcome(false, `output is not a number: "${trimmed}"`);
  }
  const value = Number(trimmed);
  const failures: string[] = [];
  if (config.value !== undefined && value !== config.value) {
    failures.push(`${value} is not ${config.value}`);
  }
  if (config.min && !compare(value, config.min.op, config.min.value)) {
    failures.push(`${value} is not ${config.min.op} ${config.min.value}`);
  }
  if (config.max && !compare(value, config.max.op, config.max.value)) {
    failures.push(`${value} is not ${config.max.op} ${config.max.value}`);
  }
  return outcome(!failures.length, failures.join("; "));
}

/**
 * @description Apply a boolean check
 * @summary The trimmed output must read `true` or `false`, ignoring case; when `expected` is set
 * it must equal it.
 * @param {PromptStudioBooleanConfig} config - optional expected value.
 * @param {string} output - the completion output.
 * @return {EvaluatorOutcome} passed or failed.
 * @function evaluateBoolean
 */
export function evaluateBoolean(
  config: PromptStudioBooleanConfig,
  output: string
): EvaluatorOutcome {
  const trimmed = String(output ?? "").trim().toLowerCase();
  if (trimmed !== "true" && trimmed !== "false") {
    return outcome(false, `output is not true or false: "${String(output ?? "").trim()}"`);
  }
  const value = trimmed === "true";
  if (config.expected !== undefined && value !== config.expected) {
    return outcome(false, `output is ${value}, expected ${config.expected}`);
  }
  return outcome(true);
}

/**
 * @description Apply a JSON check
 * @summary The whole trimmed output must parse as JSON with the chosen root type; a Markdown
 * code fence fails because it is not JSON.
 * @param {PromptStudioJsonConfig} config - the root type.
 * @param {string} output - the completion output.
 * @return {EvaluatorOutcome} passed or failed.
 * @function evaluateJson
 */
export function evaluateJson(
  config: PromptStudioJsonConfig,
  output: string
): EvaluatorOutcome {
  const trimmed = String(output ?? "").trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return outcome(false, "output is not valid JSON");
  }
  if (config.rootType === "object") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return outcome(false, "output is not a JSON object");
    }
  } else if (config.rootType === "array") {
    if (!Array.isArray(parsed)) {
      return outcome(false, "output is not a JSON array");
    }
  }
  return outcome(true);
}

function validEmail(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);
}

function validUrl(text: string): boolean {
  if (/\s/.test(text)) return false;
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function validUuid(text: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text);
}

function validDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * @description Apply a format check
 * @summary The whole trimmed output must be valid in the chosen format: a YAML or XML document
 * that parses, one email address, one http or https URL, one UUID or one existing `YYYY-MM-DD`
 * date.
 * @param {PromptStudioFormatConfig} config - the format.
 * @param {string} output - the completion output.
 * @return {EvaluatorOutcome} passed or failed.
 * @function evaluateFormat
 */
export function evaluateFormat(
  config: PromptStudioFormatConfig,
  output: string
): EvaluatorOutcome {
  const trimmed = String(output ?? "").trim();
  if (!trimmed.length) return outcome(false, `output is not a valid ${config.format}`);
  switch (config.format) {
    case "yaml": {
      try {
        parseYaml(trimmed);
        return outcome(true);
      } catch (error: unknown) {
        return outcome(
          false,
          `output is not valid YAML: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
    case "xml": {
      const result = XMLValidator.validate(trimmed);
      if (result === true) return outcome(true);
      return outcome(
        false,
        `output is not valid XML: ${result?.err?.msg ?? "invalid document"}`
      );
    }
    case "email":
      return outcome(validEmail(trimmed), "output is not one email address");
    case "url":
      return outcome(validUrl(trimmed), "output is not one http or https URL");
    case "uuid":
      return outcome(validUuid(trimmed), "output is not one UUID");
    case "date":
      return outcome(validDate(trimmed), "output is not one existing YYYY-MM-DD date");
    default:
      return { status: "error", reason: `Unknown format "${String(config.format)}"` };
  }
}

/**
 * @description Apply a time check to the completion duration
 * @param {PromptStudioTimeConfig} config - bounds and unit (`ms` or `s`).
 * @param {number | undefined} durationMs - the stored duration.
 * @return {EvaluatorOutcome} passed, failed or error when no duration is stored.
 * @function evaluateTime
 */
export function evaluateTime(
  config: PromptStudioTimeConfig,
  durationMs: number | undefined
): EvaluatorOutcome {
  if (typeof durationMs !== "number" || !Number.isFinite(durationMs)) {
    return { status: "error", reason: "no duration stored on the completion" };
  }
  const value = config.unit === "s" ? durationMs / 1000 : durationMs;
  const failures: string[] = [];
  if (!compare(value, config.max.op, config.max.value)) {
    failures.push(`${value} ${config.unit} is not ${config.max.op} ${config.max.value}`);
  }
  if (config.min && !compare(value, config.min.op, config.min.value)) {
    failures.push(`${value} ${config.unit} is not ${config.min.op} ${config.min.value}`);
  }
  return outcome(!failures.length, failures.join("; "));
}

/**
 * @description Apply a cost check to the completion's stored cost
 * @summary A completion with no known price, or with a cost in another currency than the
 * evaluator's, answers `error`; no conversion is ever made.
 * @param {PromptStudioCostConfig} config - maximum and currency.
 * @param {{ cost?: number; currency?: string; priceKnown?: boolean }} input - the stored cost.
 * @return {EvaluatorOutcome} passed, failed or error.
 * @function evaluateCost
 */
export function evaluateCost(
  config: PromptStudioCostConfig,
  input: { cost?: number; currency?: string; priceKnown?: boolean }
): EvaluatorOutcome {
  if (input.priceKnown !== true || typeof input.cost !== "number") {
    return { status: "error", reason: "the completion has no known price" };
  }
  const currency = (input.currency ?? "").trim().toUpperCase();
  if (currency !== config.currency.trim().toUpperCase()) {
    return {
      status: "error",
      reason: `the cost is in ${currency || "no currency"} and the evaluator expects ${config.currency}`,
    };
  }
  const ok = compare(input.cost, config.max.op, config.max.value);
  return outcome(
    ok,
    `cost ${input.cost} ${currency} is not ${config.max.op} ${config.max.value} ${config.currency}`
  );
}

interface SeamScore {
  score: number;
  passed: boolean;
  status: "passed" | "failed" | "error";
  reason?: string;
}

function evals(): any {
  return Service.get<any>("harness-evals");
}

function fromSeam(result: SeamScore): EvaluatorOutcome {
  return {
    status: result.status,
    ...(result.reason !== undefined ? { reason: result.reason } : {}),
    ...(typeof result.score === "number" ? { score: result.score } : {}),
  };
}

async function runRegex(
  evaluatorId: string,
  config: PromptStudioRegexConfig,
  output: string,
  ...args: any[]
): Promise<EvaluatorOutcome> {
  const seam = evals();
  if (!seam || typeof seam.scoreOutput !== "function") {
    return { status: "error", reason: "The eval scoring seam is not available" };
  }
  const result: SeamScore = await seam.scoreOutput(
    { id: evaluatorId, kind: "regex", config: { pattern: config.pattern } },
    String(output ?? ""),
    "",
    undefined,
    ...args
  );
  if (result.status === "error") return fromSeam(result);
  const guardFailure =
    result.status === "failed" &&
    (String(result.reason ?? "").startsWith("regex pattern exceeds") ||
      String(result.reason ?? "").startsWith("regex pattern is unsafe") ||
      String(result.reason ?? "").startsWith("invalid regex"));
  if (guardFailure) return fromSeam(result);
  const matched = result.passed;
  const passed = config.negate ? !matched : matched;
  return outcome(
    passed,
    config.negate
      ? matched
        ? `output matched /${config.pattern}/ and the check is negated`
        : undefined
      : result.reason
  );
}

async function runSchema(
  evaluatorId: string,
  config: PromptStudioSchemaConfig,
  output: string,
  ...args: any[]
): Promise<EvaluatorOutcome> {
  const seam = evals();
  if (!seam || typeof seam.scoreOutput !== "function") {
    return { status: "error", reason: "The eval scoring seam is not available" };
  }
  const result: SeamScore = await seam.scoreOutput(
    {
      id: evaluatorId,
      kind: "schema",
      config: { requiredKeys: config.requiredKeys },
    },
    String(output ?? ""),
    "",
    undefined,
    ...args
  );
  return fromSeam(result);
}

async function runJudge(
  evaluatorId: string,
  config: Extract<PromptStudioEvaluatorConfig, { provider: string }>,
  input: EvaluatorInput,
  ...args: any[]
): Promise<EvaluatorOutcome> {
  const seam = evals();
  if (!seam || typeof seam.scoreOutput !== "function") {
    return { status: "error", reason: "The eval scoring seam is not available" };
  }
  const result: SeamScore = await seam.scoreOutput(
    {
      id: evaluatorId,
      kind: "llm-judge",
      config: {
        provider: config.provider,
        model: config.model,
        rubric: config.rubric,
        threshold: config.threshold,
      },
    },
    String(input.output ?? ""),
    "",
    {
      ...(input.projectId ? { projectId: input.projectId } : {}),
      ...(input.sent !== undefined ? { sent: input.sent } : {}),
      ...(input.variables && typeof input.variables === "object"
        ? { variables: input.variables as Record<string, string> }
        : {}),
    },
    ...args
  );
  return fromSeam(result);
}

async function runCode(
  config: PromptStudioCodeConfig,
  input: EvaluatorInput
): Promise<EvaluatorOutcome> {
  let runner: CodeEvaluatorRunner | undefined;
  try {
    runner = Service.get<CodeEvaluatorRunner>(PROMPT_STUDIO_CODE_RUNNER_SERVICE);
  } catch {
    runner = undefined;
  }
  if (!runner || typeof runner.run !== "function") {
    return { status: "error", reason: "The code evaluator runner is not available" };
  }
  const outcome = await runner.run(config.code, {
    output: String(input.output ?? ""),
    variables: input.variables ?? [],
    sent: input.sent ?? [],
  });
  return {
    status: outcome.status,
    ...(outcome.reason !== undefined ? { reason: outcome.reason } : {}),
    ...(typeof outcome.score === "number" ? { score: outcome.score } : {}),
  };
}

async function runExternal(
  evaluatorId: string,
  config: PromptStudioExternalConfig,
  input: EvaluatorInput
): Promise<EvaluatorOutcome> {
  void evaluatorId;
  return runExternalEvaluator(
    config,
    {
      output: String(input.output ?? ""),
      variables: input.variables ?? [],
      sent: input.sent ?? [],
    },
    input.projectId
  );
}

/**
 * @description Score one completion with one evaluator kind and its configuration
 * @summary Dispatches to the pure rules of the plugin or to the core seam, the external client.
 * Any failure answers `error`; a check never throws.
 * @param {{ id?: string; kind: string; config: unknown }} evaluator - the evaluator and config.
 * @param {EvaluatorInput} input - the completion fields.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<EvaluatorOutcome>} passed, failed or error with reason.
 * @function evaluateEvaluator
 */
export async function evaluateEvaluator(
  evaluator: { id?: string; kind: string; config: unknown },
  input: EvaluatorInput,
  ...args: any[]
): Promise<EvaluatorOutcome> {
  const id = evaluator.id ?? "evaluator";
  const config = evaluator.config as any;
  try {
    switch (evaluator.kind) {
      case "text":
        return evaluateText(config as PromptStudioTextConfig, input.output ?? "");
      case "length":
        return evaluateLength(config as PromptStudioLengthConfig, input.output ?? "");
      case "number":
        return evaluateNumber(config as PromptStudioNumberConfig, input.output ?? "");
      case "boolean":
        return evaluateBoolean(config as PromptStudioBooleanConfig, input.output ?? "");
      case "json":
        return evaluateJson(config as PromptStudioJsonConfig, input.output ?? "");
      case "format":
        return evaluateFormat(config as PromptStudioFormatConfig, input.output ?? "");
      case "time":
        return evaluateTime(config as PromptStudioTimeConfig, input.durationMs);
      case "cost":
        return evaluateCost(config as PromptStudioCostConfig, input);
      case "regex":
        return await runRegex(
          id,
          config as PromptStudioRegexConfig,
          input.output ?? "",
          ...args
        );
      case "schema":
        return await runSchema(
          id,
          config as PromptStudioSchemaConfig,
          input.output ?? "",
          ...args
        );
      case "judge":
        return await runJudge(id, config, input, ...args);
      case "external":
        return await runExternal(
          id,
          config as PromptStudioExternalConfig,
          input
        );
      case "code":
        return await runCode(config as PromptStudioCodeConfig, input);
      default:
        return {
          status: "error",
          reason: `Unknown evaluator kind "${String(evaluator.kind)}"`,
        };
    }
  } catch (error: unknown) {
    return {
      status: "error",
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}
