import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { LlmSelector } from "../llm/LlmSelector";
import {
  EvalCase,
  EvalCaseResult,
  EvalRun,
  EvalSuite,
  PromptEvalRun,
  type CreateEvalSuiteRequest,
  type EvalCaseInput,
  type EvalCaseResultView,
  type EvalCaseView,
  type EvalGatePolicy,
  type EvalGraderScore,
  type EvalGraderSpec,
  type EvalScoreContext,
  type EvalScoreResult,
  type EvalRunView,
  type EvalSuiteView,
  type EvalTargetKind,
  type PromptVariant,
  type PromptVariantResult,
  type RunEvalSuiteRequest,
  type UpdateEvalSuiteRequest,
} from "./models";
import { EvalError, EvalNotFoundError, EvalValidationError } from "./errors";
import { redactSensitiveText } from "../llm/redaction";
import { BoundedRegexExecutor, REGEX_TIMEOUT_MS } from "./bounded-regex";
import { runJudgeScore } from "./judge-score";

const TARGET_KINDS: readonly EvalTargetKind[] = [
  "agent",
  "workflow_node",
  "prompt",
];
const GATE_POLICIES: readonly EvalGatePolicy[] = ["block", "warn", "off"];
const DEFAULT_THRESHOLD = 0.03;
const CASE_PASS_THRESHOLD = 0.5;

/** Maximum cases accepted by one run, prompt comparison, or frozen dataset. */
const MAX_EVAL_CASES = 500;
/** Maximum prompt variants accepted by one comparison. */
const MAX_EVAL_VARIANTS = 20;
/** Maximum model ids accepted per variant / comparison. */
const MAX_EVAL_MODEL_IDS = 5;
/** Maximum provider invocations one prompt comparison may fan out to. */
const MAX_EVAL_INVOCATIONS = 2000;
/** Wall-clock budget for one prompt comparison, in milliseconds. */
const MAX_COMPARE_DURATION_MS = 120000;
/** Maximum characters of `actual` tested by the regex grader. */
const MAX_REGEX_ACTUAL = 4096;
/** Maximum characters in a client-supplied regex pattern. */
const MAX_REGEX_PATTERN = 2048;
/** Maximum sequential unbounded quantifiers before a pattern is rejected. */
const MAX_SEQUENTIAL_QUANTIFIERS = 3;
/** Maximum characters in one frozen case's input/expected/output text. */
const MAX_EVAL_CASE_FIELD = 20000;
/** Maximum number of tags on one frozen case. */
const MAX_EVAL_CASE_TAGS = 50;
/** Maximum characters in one frozen case tag. */
const MAX_EVAL_TAG_LENGTH = 120;

/**
 * @description Detect a client-supplied regex that can catastrophically
 * backtrack.
 * @summary The `regex` grader runs synchronously on the event loop, so a
 * paren-depth-aware scan rejects a quantified group whose body carries a
 * quantifier or alternation at any depth, a quantified group that is itself
 * nested inside another quantified group, and any backreference before the
 * pattern is compiled. A flat depth-1 heuristic misses wrappers such as
 * `^((a+))+$`; tracking group frames catches those.
 * @param {string} pattern The grader pattern to inspect.
 * @returns {boolean} `true` when the pattern has an unsafe catastrophic-backtracking shape.
 * @function isUnsafeRegex
 */
function isUnsafeRegex(pattern: string): boolean {
  interface GroupFrame {
    hasQuantifier: boolean;
    hasAlternation: boolean;
  }
  const stack: GroupFrame[] = [{ hasQuantifier: false, hasAlternation: false }];
  let lastClosed: GroupFrame | undefined;
  let index = 0;

  const applyQuantifier = (): boolean => {
    const frame = stack[stack.length - 1];
    if (lastClosed) {
      // A quantified group is catastrophic when its body is itself quantified
      // or contains an alternation at any depth.
      if (lastClosed.hasQuantifier || lastClosed.hasAlternation) return true;
      frame.hasQuantifier = true;
      lastClosed = undefined;
      return false;
    }
    frame.hasQuantifier = true;
    return false;
  };

  while (index < pattern.length) {
    const char = pattern[index];
    if (char === "\\") {
      const next = pattern[index + 1];
      if ((next >= "1" && next <= "9") || next === "k") return true;
      index += 2;
      lastClosed = undefined;
      continue;
    }
    if (char === "[") {
      index += 1;
      if (pattern[index] === "^") index += 1;
      if (pattern[index] === "]") index += 1;
      while (index < pattern.length && pattern[index] !== "]") {
        index += pattern[index] === "\\" ? 2 : 1;
      }
      index += 1;
      lastClosed = undefined;
      continue;
    }
    if (char === "(") {
      let openLength = 1;
      if (pattern[index + 1] === "?") {
        const kind = pattern[index + 2];
        if (kind === ":" || kind === "=" || kind === "!") {
          openLength = 3;
        } else if (kind === "<") {
          if (pattern[index + 3] === "=" || pattern[index + 3] === "!") {
            openLength = 4;
          } else {
            let cursor = index + 3;
            while (cursor < pattern.length && pattern[cursor] !== ">") {
              cursor += 1;
            }
            openLength = cursor - index + 1;
          }
        } else {
          openLength = 2;
        }
      }
      stack.push({ hasQuantifier: false, hasAlternation: false });
      index += openLength;
      lastClosed = undefined;
      continue;
    }
    if (char === ")") {
      const closed = stack.length > 1 ? stack.pop() : undefined;
      if (closed) {
        const parent = stack[stack.length - 1];
        parent.hasQuantifier = parent.hasQuantifier || closed.hasQuantifier;
        parent.hasAlternation = parent.hasAlternation || closed.hasAlternation;
      }
      lastClosed = closed;
      index += 1;
      continue;
    }
    if (char === "|") {
      stack[stack.length - 1].hasAlternation = true;
      lastClosed = undefined;
      index += 1;
      continue;
    }
    if (char === "*" || char === "+" || char === "?") {
      if (applyQuantifier()) return true;
      index += 1;
      continue;
    }
    if (char === "{") {
      const quantifier = /^\{(\d+)(,(\d*)?)?\}/.exec(pattern.slice(index));
      if (quantifier) {
        if (applyQuantifier()) return true;
        index += quantifier[0].length;
        continue;
      }
    }
    lastClosed = undefined;
    index += 1;
  }
  return false;
}

/**
 * @description Defence-in-depth cap on sequential unbounded quantifiers.
 * @summary The {@link isUnsafeRegex} guard only catches quantifiers nested
 * inside a quantified group. A flat pattern such as `^a*a*a*a*$` is accepted by
 * that guard and backtracks cubically, so this scan counts top-level (or
 * group-nested but not group-quantified) `*`, `+`, and `{n,}` tokens and
 * rejects a pattern above {@link MAX_SEQUENTIAL_QUANTIFIERS}. Execution is
 * already bounded by {@link BoundedRegexExecutor}; this only fast-rejects the
 * common family without paying the worker timeout. `?` and bounded `{n}`/`{n,m}`
 * are not counted.
 * @param {string} pattern The grader pattern to inspect.
 * @returns {boolean} `true` when the pattern has too many unbounded quantifiers.
 * @function hasSequentialQuantifierOverflow
 */
function hasSequentialQuantifierOverflow(pattern: string): boolean {
  let count = 0;
  let index = 0;
  while (index < pattern.length) {
    const char = pattern[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "[") {
      index += 1;
      if (pattern[index] === "^") index += 1;
      if (pattern[index] === "]") index += 1;
      while (index < pattern.length && pattern[index] !== "]") {
        index += pattern[index] === "\\" ? 2 : 1;
      }
      index += 1;
      continue;
    }
    if (char === "*" || char === "+") {
      count += 1;
    } else if (char === "{") {
      const quantifier = /^\{(\d+)(,(\d*)?)?\}/.exec(pattern.slice(index));
      if (quantifier) {
        if (quantifier[2] === ",") count += 1;
        index += quantifier[0].length;
        if (count > MAX_SEQUENTIAL_QUANTIFIERS) return true;
        continue;
      }
    }
    if (count > MAX_SEQUENTIAL_QUANTIFIERS) return true;
    index += 1;
  }
  return false;
}

/**
 * @description Enforce a maximum entry count on a request field.
 * @summary Bounds a run or prompt comparison so one request cannot fan out an
 * unbounded number of cases, variants, or model ids.
 * @param {number} count The supplied entry count.
 * @param {number} max The allowed maximum.
 * @param {string} field The request field name used in the error message.
 * @returns {void}
 * @throws {EvalError} When `count` exceeds `max`; the error carries HTTP 400.
 * @function enforceCap
 */
function enforceCap(count: number, max: number, field: string): void {
  if (count > max) {
    throw new EvalError(`${field} must contain at most ${max} entries`, 400);
  }
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || !value.trim().length) {
    throw new EvalValidationError(`${field} must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw new EvalValidationError(
      `${field} must be at most ${max} characters`
    );
  }
  return trimmed;
}

function optionalText(
  value: unknown,
  field: string,
  max: number
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new EvalValidationError(`${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw new EvalValidationError(
      `${field} must be at most ${max} characters`
    );
  }
  return trimmed;
}

function threshold(value: unknown, fallback: number): number {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new EvalValidationError(
      "regressionThreshold must be a non-negative number"
    );
  }
  return value;
}

function targetKind(value: unknown): EvalTargetKind {
  if (
    typeof value !== "string" ||
    !TARGET_KINDS.includes(value as EvalTargetKind)
  ) {
    throw new EvalValidationError(
      `targetKind must be one of ${TARGET_KINDS.join(", ")}`
    );
  }
  return value as EvalTargetKind;
}

function gatePolicy(value: unknown): EvalGatePolicy {
  if (value === undefined) return "warn";
  if (
    typeof value !== "string" ||
    !GATE_POLICIES.includes(value as EvalGatePolicy)
  ) {
    throw new EvalValidationError(
      `gatePolicy must be one of ${GATE_POLICIES.join(", ")}`
    );
  }
  return value as EvalGatePolicy;
}

function normalizeGraders(
  value: unknown,
  allowCustom = false
): EvalGraderSpec[] {
  if (value === undefined) return [{ id: "exact", kind: "exact", weight: 1 }];
  if (!Array.isArray(value) || !value.length) {
    throw new EvalValidationError("graders must be a non-empty array");
  }
  return value.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw new EvalValidationError(`graders[${index}] must be an object`);
    }
    const spec = entry as Partial<EvalGraderSpec>;
    const id = text(spec.id ?? `grader-${index + 1}`, "grader.id", 120);
    const kind = (spec.kind ?? "exact") as EvalGraderSpec["kind"];
    if (kind === "custom" && !allowCustom) {
      throw new EvalError(
        `graders[${index}].kind "custom" is not supported`,
        400
      );
    }
    if (
      !["exact", "contains", "regex", "schema", "llm-judge", "custom"].includes(
        kind
      )
    ) {
      throw new EvalValidationError(
        `graders[${index}].kind "${String(kind)}" is not supported`
      );
    }
    const weight =
      typeof spec.weight === "number" && spec.weight > 0 ? spec.weight : 1;
    return { id, kind, weight, config: spec.config };
  });
}

function asString(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * @description Render a value to its capped string form.
 * @summary JSON-encodes non-string values and rejects a rendered length above
 * `max`, so a frozen case cannot persist an oversized `expected`/`output`
 * field.
 * @param {unknown} value The raw value to render.
 * @param {string} field The request field name used in the error message.
 * @param {number} max The maximum allowed rendered length.
 * @returns {string} The rendered value.
 * @throws {EvalValidationError} When the rendered value exceeds `max`.
 * @function cappedAsString
 */
function cappedAsString(value: unknown, field: string, max: number): string {
  const rendered = asString(value);
  if (rendered.length > max) {
    throw new EvalValidationError(`${field} must be at most ${max} characters`);
  }
  return rendered;
}

/**
 * @description Normalize a frozen case's tag list under its per-request caps.
 * @summary Enforces {@link MAX_EVAL_CASE_TAGS} tags per case and
 * {@link MAX_EVAL_TAG_LENGTH} characters per tag; a non-array value is treated
 * as absent.
 * @param {unknown} value The raw tags value supplied with the case input.
 * @param {string} field The request field name used in the error message.
 * @returns {string[] | undefined} The normalized tags, or `undefined` when absent.
 * @throws {EvalValidationError} When a tag exceeds its length cap.
 * @function tagList
 */
function tagList(value: unknown, field: string): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  enforceCap(value.length, MAX_EVAL_CASE_TAGS, field);
  return value.map((tag, index) => {
    const rendered = String(tag);
    if (rendered.length > MAX_EVAL_TAG_LENGTH) {
      throw new EvalValidationError(
        `${field}[${index}] must be at most ${MAX_EVAL_TAG_LENGTH} characters`
      );
    }
    return rendered;
  });
}

/**
 * @description Eval domain service: suites, frozen datasets, runs, results.
 * @summary Owns the eval plane described by the Phase-2 proposal §5.16/§5.17.
 * Suites bind a target, a frozen dataset revision, an ordered grader list, and
 * a regression gate. Runs score each case with deterministic graders
 * (`exact`, `contains`, `regex`, `schema`) and optionally a live prompt call via
 * the {@link LlmSelector} seam; a case that carries a recorded `output` is
 * scored offline, so the same frozen dataset reconciles deterministically.
 * Runs and prompt comparisons are bounded ({@link MAX_EVAL_CASES},
 * {@link MAX_EVAL_VARIANTS}, {@link MAX_EVAL_MODEL_IDS}), the `regex` grader
 * rejects catastrophic-backtracking patterns before compiling, tests at most
 * {@link MAX_REGEX_ACTUAL} characters of the output, and executes every
 * user-supplied pattern in a worker thread with a {@link REGEX_TIMEOUT_MS}ms
 * hard timeout; a timed-out pattern is graded unsafe without blocking the
 * event loop. Persisted error text is passed through `redactSensitiveText`
 * before it leaves the service.
 * @class EvalService
 * @extends Service
 * @category Evals
 * @example
 * ```typescript
 * const evals = Service.get<EvalService>("harness-evals");
 * const suite = await evals.createSuite({ title: "prompt", targetKind: "prompt" });
 * const run = await evals.run(suite.id, { cases: [{ input: "2+2", expected: "4", output: "4" }] });
 * ```
 */
@service("harness-evals")
export class EvalService extends Service {
  private suites?: ModelService<EvalSuite>;
  private cases?: ModelService<EvalCase>;
  private runs?: ModelService<EvalRun>;
  private results?: ModelService<EvalCaseResult>;
  private promptRuns?: ModelService<PromptEvalRun>;
  private regexExecutor?: BoundedRegexExecutor;

  constructor() {
    super();
  }

  private boundedRegex(): BoundedRegexExecutor {
    return (this.regexExecutor ??= new BoundedRegexExecutor());
  }

  private suitesRepo(): ModelService<EvalSuite> {
    return (this.suites ??= ModelService.forModel(EvalSuite) as ModelService<EvalSuite>);
  }

  private casesRepo(): ModelService<EvalCase> {
    return (this.cases ??= ModelService.forModel(EvalCase) as ModelService<EvalCase>);
  }

  private runsRepo(): ModelService<EvalRun> {
    return (this.runs ??= ModelService.forModel(EvalRun) as ModelService<EvalRun>);
  }

  private resultsRepo(): ModelService<EvalCaseResult> {
    return (this.results ??= ModelService.forModel(
      EvalCaseResult
    ) as ModelService<EvalCaseResult>);
  }

  private promptRunsRepo(): ModelService<PromptEvalRun> {
    return (this.promptRuns ??= ModelService.forModel(
      PromptEvalRun
    ) as ModelService<PromptEvalRun>);
  }

  /**
   * @description List eval suites, optionally scoped to a project.
   * @param {Object} [query] - optional project filter; supports `projectId`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<EvalSuiteView[]>} suites sorted by title.
   */
  async listSuites(
    query: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<EvalSuiteView[]> {
    const rows = (await this.suitesRepo().select().execute(
      ...args
    )) as EvalSuite[];
    return rows
      .filter((row) => !query.projectId || row.projectId === query.projectId)
      .sort((left, right) => left.title.localeCompare(right.title))
      .map((row) => this.suiteView(row));
  }

  /**
   * @description Read one eval suite.
   * @param {string} id - suite id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<EvalSuiteView>} the suite.
   */
  async getSuite(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalSuiteView> {
    return this.suiteView(await this.suiteRow(id, ...args));
  }

  /**
   * @description Create an eval suite.
   * @param {CreateEvalSuiteRequest} request - suite fields.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<EvalSuiteView>} the created suite.
   */
  async createSuite(
    request: CreateEvalSuiteRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalSuiteView> {
    if (!request || typeof request !== "object") {
      throw new EvalValidationError("An eval suite create request is required");
    }
    const now = Date.now();
    const row = new EvalSuite({
      id: randomUUID(),
      projectId: optionalText(request.projectId, "projectId", 120),
      title: text(request.title, "title", 200),
      description: optionalText(request.description, "description", 5000),
      targetKind: targetKind(request.targetKind),
      targetId: optionalText(request.targetId, "targetId", 240),
      prompt: optionalText(request.prompt, "prompt", 20000),
      datasetId: optionalText(request.datasetId, "datasetId", 160) ?? "default",
      datasetRevision:
        optionalText(request.datasetRevision, "datasetRevision", 80) ?? "v1",
      graders: normalizeGraders(request.graders),
      baselineRunId: optionalText(request.baselineRunId, "baselineRunId", 120),
      regressionThreshold: threshold(
        request.regressionThreshold,
        DEFAULT_THRESHOLD
      ),
      gatePolicy: gatePolicy(request.gatePolicy),
      schedule: optionalText(request.schedule, "schedule", 120),
      createdAt: now,
      updatedAt: now,
    });
    return this.suiteView(await this.suitesRepo().create(row, ...args));
  }

  /**
   * @description Patch an eval suite.
   * @param {string} id - suite id.
   * @param {UpdateEvalSuiteRequest} patch - fields to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<EvalSuiteView>} the updated suite.
   */
  async updateSuite(
    id: string,
    patch: UpdateEvalSuiteRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalSuiteView> {
    const current = await this.suiteRow(id, ...args);
    const next = new EvalSuite({
      ...current,
      projectId:
        patch.projectId === undefined
          ? current.projectId
          : optionalText(patch.projectId, "projectId", 120),
      title:
        patch.title === undefined ? current.title : text(patch.title, "title", 200),
      description:
        patch.description === undefined
          ? current.description
          : optionalText(patch.description, "description", 5000),
      targetKind:
        patch.targetKind === undefined
          ? current.targetKind
          : targetKind(patch.targetKind),
      targetId:
        patch.targetId === undefined
          ? current.targetId
          : optionalText(patch.targetId, "targetId", 240),
      prompt:
        patch.prompt === undefined
          ? current.prompt
          : optionalText(patch.prompt, "prompt", 20000),
      datasetId:
        patch.datasetId === undefined
          ? current.datasetId
          : optionalText(patch.datasetId, "datasetId", 160) ?? "default",
      datasetRevision:
        patch.datasetRevision === undefined
          ? current.datasetRevision
          : optionalText(patch.datasetRevision, "datasetRevision", 80) ?? "v1",
      graders:
        patch.graders === undefined
          ? current.graders
          : normalizeGraders(patch.graders),
      baselineRunId:
        patch.baselineRunId === undefined
          ? current.baselineRunId
          : optionalText(patch.baselineRunId, "baselineRunId", 120),
      regressionThreshold:
        patch.regressionThreshold === undefined
          ? current.regressionThreshold
          : threshold(patch.regressionThreshold, current.regressionThreshold),
      gatePolicy:
        patch.gatePolicy === undefined
          ? current.gatePolicy
          : gatePolicy(patch.gatePolicy),
      schedule:
        patch.schedule === undefined
          ? current.schedule
          : optionalText(patch.schedule, "schedule", 120),
      updatedAt: Date.now(),
    });
    return this.suiteView(await this.suitesRepo().update(next, ...args));
  }

  /**
   * @description Delete an eval suite and its cases.
   * @param {string} id - suite id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<{removed: boolean}>} the removal result.
   */
  async removeSuite(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ removed: boolean }> {
    const suite = await this.suiteRow(id, ...args);
    const cases = await this.caseRows(suite.id, false, ...args);
    for (const row of cases) {
      await this.casesRepo().delete(row.id, ...args);
    }
    await this.suitesRepo().delete(suite.id, ...args);
    return { removed: true };
  }

  /**
   * @description List the frozen cases of a suite.
   * @param {string} suiteId - suite id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<EvalCaseView[]>} the cases ordered by position.
   */
  async listCases(
    suiteId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalCaseView[]> {
    const suite = await this.suiteRow(suiteId, ...args);
    return (await this.caseRows(suite.id, false, ...args)).map((row) =>
      this.caseView(row)
    );
  }

  /**
   * @description Replace a suite's dataset and freeze a new revision.
   * @summary Validates and caps the supplied cases at {@link MAX_EVAL_CASES}
   * (with per-field and tag caps) before deleting any existing case, so a
   * rejected freeze preserves the current dataset. It then inserts the cases
   * under a new revision and pins the revision on the suite so later runs stay
   * reproducible.
   * @param {string} suiteId - suite id.
   * @param {EvalCaseInput[]} cases - the frozen dataset cases.
   * @param {string} [revision] - explicit revision label; defaults to `v{n}`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<Object>} the frozen set `{ revision, cases }`.
   */
  async freezeDataset(
    suiteId: string,
    cases: EvalCaseInput[],
    revision?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ revision: string; cases: EvalCaseView[] }> {
    const suite = await this.suiteRow(suiteId, ...args);
    if (!Array.isArray(cases) || !cases.length) {
      throw new EvalValidationError("At least one case is required");
    }
    enforceCap(cases.length, MAX_EVAL_CASES, "cases");
    const normalized = cases.map((entry, index) => {
      if (!entry || typeof entry !== "object") {
        throw new EvalValidationError(`cases[${index}] must be an object`);
      }
      return {
        input: text(entry.input, `cases[${index}].input`, MAX_EVAL_CASE_FIELD),
        expected: cappedAsString(
          entry.expected,
          `cases[${index}].expected`,
          MAX_EVAL_CASE_FIELD
        ),
        output:
          entry.output === undefined
            ? undefined
            : cappedAsString(
                entry.output,
                `cases[${index}].output`,
                MAX_EVAL_CASE_FIELD
              ),
        tags: tagList(entry.tags, `cases[${index}].tags`),
      };
    });
    const previous = await this.caseRows(suite.id, false, ...args);
    for (const row of previous) {
      await this.casesRepo().delete(row.id, ...args);
    }
    const nextRevision =
      optionalText(revision, "revision", 80) ??
      `v${Number.parseInt(suite.datasetRevision.replace(/^v/, ""), 10) + 1 || 2}`;
    const now = Date.now();
    const created: EvalCase[] = [];
    for (const [index, entry] of normalized.entries()) {
      const row = new EvalCase({
        id: randomUUID(),
        suiteId: suite.id,
        datasetRevision: nextRevision,
        order: index,
        input: entry.input,
        expected: entry.expected,
        output: entry.output,
        tags: entry.tags,
        createdAt: now,
      });
      created.push(await this.casesRepo().create(row, ...args));
    }
    await this.suitesRepo().update(
      new EvalSuite({
        ...suite,
        datasetRevision: nextRevision,
        updatedAt: now,
      }),
      ...args
    );
    return {
      revision: nextRevision,
      cases: created
        .sort((left, right) => left.order - right.order)
        .map((row) => this.caseView(row)),
    };
  }

  /**
   * @description List runs for a suite.
   * @param {string} suiteId - suite id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<EvalRunView[]>} runs newest first.
   */
  async listRuns(
    suiteId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalRunView[]> {
    const suite = await this.suiteRow(suiteId, ...args);
    const rows = (await this.runsRepo().select().execute(...args)) as EvalRun[];
    return rows
      .filter((row) => row.suiteId === suite.id)
      .sort((left, right) => right.startedAt - left.startedAt)
      .map((row) => this.runView(row));
  }

  /**
   * @description Read one run.
   * @param {string} runId - run id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<EvalRunView>} the run.
   */
  async getRun(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalRunView> {
    return this.runView(await this.runRow(runId, ...args));
  }

  /**
   * @description List the per-case results of one run.
   * @param {string} runId - run id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<EvalCaseResultView[]>} the results.
   */
  async listResults(
    runId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalCaseResultView[]> {
    await this.runRow(runId, ...args);
    const rows = (await this.resultsRepo().select().execute(
      ...args
    )) as EvalCaseResult[];
    return rows
      .filter((row) => row.runId === runId)
      .map((row) => this.resultView(row));
  }

  /**
   * @description Execute one suite over its frozen (or inline) cases.
   * @summary Scores each case with the suite's graders, persists every result,
   * and computes the run's pass rate, weighted score, and regression gate.
   * A case carrying a recorded `output` is scored deterministically; a
   * prompt-target suite without a recorded output calls the LLM seam.
   * Cases are capped at {@link MAX_EVAL_CASES}; failures are redacted before
   * they are persisted on the run.
   * @param {string} suiteId - suite id.
   * @param {RunEvalSuiteRequest} [request] - optional model/overrides.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<EvalRunView>} the completed run.
   * @throws {EvalValidationError} when no cases are supplied or a case is invalid.
   * @throws {EvalError} when the case count exceeds {@link MAX_EVAL_CASES}.
   */
  async run(
    suiteId: string,
    request: RunEvalSuiteRequest = {},
    ...args: MaybeContextualArg<any>
  ): Promise<EvalRunView> {
    const suite = await this.suiteRow(suiteId, ...args);
    const storedCases = await this.caseRows(suite.id, false, ...args);
    const inline: EvalCaseInput[] | undefined = Array.isArray(request.cases)
      ? request.cases
      : undefined;
    const cases: EvalCaseInput[] = inline?.length
      ? inline
      : storedCases.map((row) => ({
          input: row.input,
          expected: row.expected,
          output: row.output,
          tags: row.tags,
        }));
    if (!cases.length) {
      throw new EvalValidationError(
        `Suite "${suite.id}" has no cases; freeze a dataset or pass inline cases`
      );
    }
    enforceCap(cases.length, MAX_EVAL_CASES, "cases");
    const baselineRunId = request.baselineRunId ?? suite.baselineRunId;
    const baseline = baselineRunId
      ? (await this.runsRepo()
          .read(baselineRunId, ...args)
          .catch(() => undefined)) as EvalRun | undefined
      : undefined;
    const startedAt = Date.now();
    const run = await this.runsRepo().create(
      new EvalRun({
        id: randomUUID(),
        suiteId: suite.id,
        datasetRevision: suite.datasetRevision,
        status: "running",
        model: optionalText(request.model, "model", 160),
        provider: optionalText(request.provider, "provider", 80),
        passRate: 0,
        weightedScore: 0,
        baselineRunId,
        totalCases: cases.length,
        passedCases: 0,
        failedCases: 0,
        startedAt,
      }),
      ...args
    );

    let passed = 0;
    let scoreSum = 0;
    let error: string | undefined;
    try {
      for (const [index, entry] of cases.entries()) {
        const caseStart = Date.now();
        const input = text(entry.input, `cases[${index}].input`, 20000);
        const expected = asString(entry.expected);
        let actual: string;
        try {
          actual =
            entry.output === undefined
              ? await this.invoke(suite, input, request, ...args)
              : asString(entry.output);
        } catch (invokeError: unknown) {
          actual = "";
          error = redactSensitiveText(
            invokeError instanceof Error
              ? invokeError.message
              : String(invokeError)
          );
        }
        const graded = await this.grade(suite.graders, actual, expected, {
          projectId: suite.projectId,
        });
        if (graded.passed) passed += 1;
        scoreSum += graded.score;
        await this.resultsRepo().create(
          new EvalCaseResult({
            id: randomUUID(),
            runId: run.id,
            suiteId: suite.id,
            caseId: `case-${index}`,
            input,
            expected,
            output: actual,
            passed: graded.passed,
            score: graded.score,
            graderScores: graded.graders,
            reason: graded.reason,
            durationMs: Date.now() - caseStart,
          }),
          ...args
        );
      }
    } catch (failure: unknown) {
      error = redactSensitiveText(
        failure instanceof Error ? failure.message : String(failure)
      );
    }

    const total = cases.length;
    const passRate = total ? passed / total : 0;
    const weightedScore = total ? scoreSum / total : 0;
    const deltaVsBaseline = baseline
      ? passRate - baseline.passRate
      : undefined;
    const gate = this.gateOf(suite, passRate, baseline);
    const status = error ? "error" : passRate >= CASE_PASS_THRESHOLD ? "passed" : "failed";
    const finished = await this.runsRepo().update(
      new EvalRun({
        ...run,
        status,
        passRate,
        weightedScore,
        gate,
        deltaVsBaseline,
        passedCases: passed,
        failedCases: total - passed,
        error,
        finishedAt: Date.now(),
      }),
      ...args
    );
    return this.runView(finished);
  }

  /**
   * @description Compare prompt variants on a frozen dataset.
   * @summary Builds a variant×model matrix by scoring each variant against the
   * same cases. A case's recorded `output` is used when present; otherwise the
   * variant prompt is executed through the LLM seam. Variants, model ids, and
   * cases are capped ({@link MAX_EVAL_VARIANTS}, {@link MAX_EVAL_MODEL_IDS},
   * {@link MAX_EVAL_CASES}), and the combined variant×model×case fan-out is
   * capped by {@link MAX_EVAL_INVOCATIONS} before any provider call. A provider
   * failure is rethrown with `redactSensitiveText` applied to its message, and
   * a comparison is bounded by {@link MAX_COMPARE_DURATION_MS}.
   * @param {Object} request - the comparison request: optional `suiteId`/`cases`
   * plus the required `variants` and optional `modelIds`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<PromptVariantResult[]>} the matrix results.
   * @throws {EvalValidationError} when `variants` is empty or `cases` is missing.
   * @throws {EvalError} when a variant/model/case count or the combined
   * invocation count exceeds its cap, or the comparison exceeds its time budget.
   */
  async comparePrompt(
    request: {
      suiteId?: string;
      cases?: EvalCaseInput[];
      variants: PromptVariant[];
      modelIds?: string[];
    },
    ...args: MaybeContextualArg<any>
  ): Promise<PromptVariantResult[]> {
    if (!request || !Array.isArray(request.variants) || !request.variants.length) {
      throw new EvalValidationError("variants must be a non-empty array");
    }
    enforceCap(request.variants.length, MAX_EVAL_VARIANTS, "variants");
    if (request.modelIds) {
      enforceCap(request.modelIds.length, MAX_EVAL_MODEL_IDS, "modelIds");
    }
    const plan = request.variants.map((variant, index) => {
      const variantId = text(variant?.id, `variants[${index}].id`, 80);
      const prompt = text(variant?.prompt, `variants[${index}].prompt`, 20000);
      if (variant?.modelIds) {
        enforceCap(
          variant.modelIds.length,
          MAX_EVAL_MODEL_IDS,
          "variant.modelIds"
        );
      }
      const models = variant?.modelIds?.length
        ? variant.modelIds
        : request.modelIds?.length
        ? request.modelIds
        : [undefined];
      return { variant, variantId, prompt, models };
    });
    const suite = request.suiteId
      ? await this.suiteRow(request.suiteId, ...args)
      : undefined;
    const cases = request.cases?.length
      ? request.cases
      : suite
      ? (await this.caseRows(suite.id, false, ...args)).map((row) => ({
          input: row.input,
          expected: row.expected,
          output: row.output,
        }))
      : [];
    if (!cases.length) {
      throw new EvalValidationError(
        "Prompt comparison requires cases or a suite with frozen cases"
      );
    }
    enforceCap(cases.length, MAX_EVAL_CASES, "cases");
    const casesNeedingInvocation = cases.filter(
      (entry) => entry.output === undefined
    ).length;
    const plannedInvocations = plan.reduce(
      (total, entry) => total + entry.models.length * casesNeedingInvocation,
      0
    );
    if (plannedInvocations > MAX_EVAL_INVOCATIONS) {
      throw new EvalError(
        `prompt comparison would invoke the provider ${plannedInvocations} times; maximum is ${MAX_EVAL_INVOCATIONS}`,
        400
      );
    }
    const graders = suite?.graders ?? [{ id: "exact", kind: "exact", weight: 1 }];
    const deadline = Date.now() + MAX_COMPARE_DURATION_MS;
    const results: PromptVariantResult[] = [];
    for (const [variantIndex, planned] of plan.entries()) {
      const { variantId, prompt, models } = planned;
      for (const modelId of models) {
        let passed = 0;
        let scoreSum = 0;
        const regressions: PromptVariantResult["regressions"] = [];
        for (const [index, entry] of cases.entries()) {
          const expected = asString(entry.expected);
          let actual: string;
          if (entry.output === undefined) {
            if (Date.now() > deadline) {
              throw new EvalError(
                `prompt comparison exceeded its ${MAX_COMPARE_DURATION_MS}ms time budget`,
                504
              );
            }
            try {
              actual = await this.invokePrompt(
                prompt,
                entry.input,
                modelId,
                undefined,
                ...args
              );
            } catch (invokeError: unknown) {
              throw new EvalError(
                redactSensitiveText(
                  invokeError instanceof Error
                    ? invokeError.message
                    : String(invokeError)
                ) ?? "prompt comparison provider invocation failed",
                502
              );
            }
          } else {
            actual = asString(entry.output);
          }
          const graded = await this.grade(graders, actual, expected, {
            projectId: suite?.projectId,
          });
          if (graded.passed) passed += 1;
          scoreSum += graded.score;
          if (!graded.passed) {
            regressions.push({
              caseId: `case-${index}`,
              delta: graded.score,
              reason: graded.reason ?? "case failed",
            });
          }
        }
        const pass = cases.length ? passed / cases.length : 0;
        const score = cases.length ? scoreSum / cases.length : 0;
        results.push({
          variantId,
          modelId,
          pass,
          score,
          deltaVsBaseline:
            variantIndex === 0 ? 0 : pass - (results[0]?.pass ?? 0),
          regressions,
        });
      }
    }
    await this.promptRunsRepo().create(
      new PromptEvalRun({
        id: randomUUID(),
        suiteId: suite?.id,
        datasetRevision: suite?.datasetRevision,
        variants: request.variants,
        results,
        createdAt: Date.now(),
      }),
      ...args
    );
    return results;
  }

  private async invoke(
    suite: EvalSuite,
    input: string,
    request: RunEvalSuiteRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    if (!suite.prompt) {
      throw new EvalError(
        `Suite "${suite.id}" cannot execute a case without a recorded output or a prompt target`,
        422
      );
    }
    return this.invokePrompt(
      suite.prompt,
      input,
      request.model,
      request.provider,
      ...args
    );
  }

  private async invokePrompt(
    prompt: string,
    input: string,
    model: string | undefined,
    provider?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const selector = Service.get<LlmSelector>("harness-llm");
    if (!selector) {
      throw new EvalError("The LLM selector is not available", 503);
    }
    const request = {
      model,
      messages: [
        {
          id: randomUUID(),
          role: "user" as const,
          content: `${prompt}\n\n${input}`,
        },
      ],
    };
    if (provider) {
      const client = await selector.clientFor(provider, model ?? "", ...args);
      try {
        const response = await client.stream(request, () => undefined);
        return asString(response.message?.content);
      } finally {
        if (client !== selector.client && typeof client.shutdown === "function") {
          await client.shutdown().catch(() => undefined);
        }
      }
    }
    const response = await selector.stream(
      request,
      () => undefined,
      ...args
    );
    return asString(response.message?.content);
  }

  private async grade(
    graders: EvalGraderSpec[],
    actual: string,
    expected: string,
    context?: EvalScoreContext
  ): Promise<{
    passed: boolean;
    score: number;
    graders: EvalGraderScore[];
    reason?: string;
  }> {
    const scores: EvalGraderScore[] = [];
    for (const grader of graders) {
      const weight = grader.weight && grader.weight > 0 ? grader.weight : 1;
      const result = await this.scoreOutput(grader, actual, expected, context);
      const errored = result.status === "error";
      scores.push({
        graderId: grader.id,
        kind: grader.kind,
        weight,
        score: errored ? 0 : result.score,
        passed: !errored && result.passed,
        reason: errored
          ? `error: ${result.reason ?? "grader could not run"}`
          : result.reason,
      });
    }
    const totalWeight = scores.reduce((sum, entry) => sum + entry.weight, 0);
    const weighted = totalWeight
      ? scores.reduce((sum, entry) => sum + entry.score * entry.weight, 0) /
        totalWeight
      : 0;
    const passed = scores.every((entry) => entry.passed);
    const failed = scores.find((entry) => !entry.passed);
    return {
      passed,
      score: weighted,
      graders: scores,
      reason: failed?.reason,
    };
  }

  /**
   * @description Score one grader against an actual output
   * @summary Public scoring seam reached by `Service.get("harness-evals")`. `exact`, `contains`,
   * `regex` and `schema` score 1 passed or 0 failed; the `regex` grader runs on the core bounded
   * worker and a time out or invalid pattern is an `error`; `llm-judge` asks the judge's own
   * provider and model through the call gate, records its cost under `context.projectId` and
   * scores `(weighted mean - 1) / 4`. The judge prompt carries the rubric, the sent messages,
   * the expected value and the output, each marked as data to be judged. An unparseable answer,
   * a missing criterion or a score outside 1 to 5 is an `error`.
   * @param {EvalGraderSpec} grader - the grader and its config.
   * @param {string} actual - the output under test.
   * @param {string} expected - the expected value (or case input for the judge).
   * @param {EvalScoreContext} [context] - project, sent messages and variables.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context.
   * @return {Promise<EvalScoreResult>} score, passed, status and reason.
   */
  async scoreOutput(
    grader: EvalGraderSpec,
    actual: string,
    expected: string,
    context?: EvalScoreContext,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalScoreResult> {
    const kind = grader?.kind;
    if (kind === "llm-judge") {
      return runJudgeScore(grader, actual, expected, context, ...args);
    }
    const result = await this.scoreDeterministic(
      grader ?? { id: "grader", kind: "exact" },
      actual ?? "",
      expected ?? ""
    );
    return {
      ...result,
      status: result.status ?? (result.passed ? "passed" : "failed"),
    };
  }

  private async scoreDeterministic(
    grader: EvalGraderSpec,
    actual: string,
    expected: string
  ): Promise<EvalScoreResult> {
    switch (grader.kind) {
      case "exact":
        return {
          score: actual.trim() === expected.trim() ? 1 : 0,
          passed: actual.trim() === expected.trim(),
          status:
            actual.trim() === expected.trim() ? "passed" : "failed",
          reason:
            actual.trim() === expected.trim()
              ? undefined
              : "output did not match the expected value",
        };
      case "contains":
        return {
          score: actual.includes(expected) ? 1 : 0,
          passed: actual.includes(expected),
          status: actual.includes(expected) ? "passed" : "failed",
          reason: actual.includes(expected)
            ? undefined
            : "output did not contain the expected value",
        };
      case "regex": {
        const pattern = String(grader.config?.["pattern"] ?? expected);
        if (pattern.length > MAX_REGEX_PATTERN) {
          return {
            score: 0,
            passed: false,
            status: "failed",
            reason: `regex pattern exceeds ${MAX_REGEX_PATTERN} characters`,
          };
        }
        if (isUnsafeRegex(pattern)) {
          return {
            score: 0,
            passed: false,
            status: "failed",
            reason:
              "regex pattern is unsafe (nested quantifiers, quantified alternation, or backreferences)",
          };
        }
        if (hasSequentialQuantifierOverflow(pattern)) {
          return {
            score: 0,
            passed: false,
            status: "failed",
            reason: `regex pattern is unsafe (more than ${MAX_SEQUENTIAL_QUANTIFIERS} sequential unbounded quantifiers)`,
          };
        }
        const candidate =
          actual.length > MAX_REGEX_ACTUAL
            ? actual.slice(0, MAX_REGEX_ACTUAL)
            : actual;
        const outcome = await this.boundedRegex().test(pattern, candidate);
        if (outcome.timedOut) {
          return {
            score: 0,
            passed: false,
            status: "error",
            reason: `regex execution timed out after ${REGEX_TIMEOUT_MS}ms (bounded worker)`,
          };
        }
        if (outcome.error) {
          return {
            score: 0,
            passed: false,
            status: "error",
            reason: `invalid regex: ${outcome.error}`,
          };
        }
        return {
          score: outcome.matched ? 1 : 0,
          passed: outcome.matched,
          status: outcome.matched ? "passed" : "failed",
          reason: outcome.matched
            ? undefined
            : `output did not match /${pattern}/`,
        };
      }
      case "schema": {
        const required = Array.isArray(grader.config?.["requiredKeys"])
          ? (grader.config?.["requiredKeys"] as unknown[]).map(String)
          : [];
        let parsed: unknown;
        try {
          parsed = JSON.parse(actual);
        } catch {
          return {
            score: 0,
            passed: false,
            status: "failed",
            reason: "output is not valid JSON",
          };
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return {
            score: 0,
            passed: false,
            status: "failed",
            reason: "output is not a JSON object",
          };
        }
        const record = parsed as Record<string, unknown>;
        const missing = required.filter(
          (key) => !Object.prototype.hasOwnProperty.call(record, key)
        );
        return {
          score: missing.length ? 0 : 1,
          passed: !missing.length,
          status: missing.length ? "failed" : "passed",
          reason: missing.length
            ? `output is missing keys: ${missing.join(", ")}`
            : undefined,
        };
      }
      default:
        return {
          score: 0,
          passed: false,
          status: "error",
          reason: `grader "${grader.kind}" requires a contributed implementation`,
        };
    }
  }

  private gateOf(
    suite: EvalSuite,
    passRate: number,
    baseline: EvalRun | undefined
  ): "pass" | "fail" | "warn" | "off" {
    if (suite.gatePolicy === "off") return "off";
    if (!baseline) return "pass";
    const drop = baseline.passRate - passRate;
    if (drop > suite.regressionThreshold) {
      return suite.gatePolicy === "block" ? "fail" : "warn";
    }
    return "pass";
  }

  private async suiteRow(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalSuite> {
    const key = optionalText(id, "suiteId", 120);
    if (!key) throw new EvalNotFoundError("An eval suite id is required");
    try {
      return (await this.suitesRepo().read(key, ...args)) as EvalSuite;
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new EvalNotFoundError(`Eval suite "${key}" was not found`);
      }
      throw error instanceof EvalError ? error : new EvalError(error, 500);
    }
  }

  private async caseRows(
    suiteId: string,
    strict = true,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalCase[]> {
    const rows = (await this.casesRepo().select().execute(
      ...args
    )) as EvalCase[];
    const scoped = rows
      .filter((row) => row.suiteId === suiteId)
      .sort((left, right) => left.order - right.order);
    if (strict && !scoped.length) {
      throw new EvalNotFoundError(
        `Eval suite "${suiteId}" has no frozen cases`
      );
    }
    return scoped;
  }

  private async runRow(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<EvalRun> {
    const key = optionalText(id, "runId", 120);
    if (!key) throw new EvalNotFoundError("An eval run id is required");
    try {
      return (await this.runsRepo().read(key, ...args)) as EvalRun;
    } catch (error: unknown) {
      if (error instanceof NotFoundError) {
        throw new EvalNotFoundError(`Eval run "${key}" was not found`);
      }
      throw error instanceof EvalError ? error : new EvalError(error, 500);
    }
  }

  private suiteView(row: EvalSuite): EvalSuiteView {
    return {
      id: row.id,
      projectId: row.projectId,
      title: row.title,
      description: row.description,
      targetKind: row.targetKind,
      targetId: row.targetId,
      prompt: row.prompt,
      datasetId: row.datasetId,
      datasetRevision: row.datasetRevision,
      graders: row.graders,
      baselineRunId: row.baselineRunId,
      regressionThreshold: row.regressionThreshold,
      gatePolicy: row.gatePolicy,
      schedule: row.schedule,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private caseView(row: EvalCase): EvalCaseView {
    return {
      id: row.id,
      suiteId: row.suiteId,
      datasetRevision: row.datasetRevision,
      order: row.order,
      input: row.input,
      expected: row.expected,
      output: row.output,
      tags: row.tags,
      createdAt: row.createdAt,
    };
  }

  private runView(row: EvalRun): EvalRunView {
    return {
      id: row.id,
      suiteId: row.suiteId,
      datasetRevision: row.datasetRevision,
      status: row.status,
      model: row.model,
      provider: row.provider,
      passRate: row.passRate,
      weightedScore: row.weightedScore,
      gate: row.gate,
      baselineRunId: row.baselineRunId,
      deltaVsBaseline: row.deltaVsBaseline,
      totalCases: row.totalCases,
      passedCases: row.passedCases,
      failedCases: row.failedCases,
      error: redactSensitiveText(row.error),
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
    };
  }

  private resultView(row: EvalCaseResult): EvalCaseResultView {
    return {
      id: row.id,
      runId: row.runId,
      suiteId: row.suiteId,
      caseId: row.caseId,
      input: row.input,
      expected: row.expected,
      output: row.output,
      passed: row.passed,
      score: row.score,
      graderScores: row.graderScores,
      reason: row.reason,
      durationMs: row.durationMs,
    };
  }
}
