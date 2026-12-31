import type { BlockKind, WorkflowBlock } from "./types";

/**
 * Inclusive ranges of the limits a block and a workflow document may declare.
 * @summary `timeoutMinutes`, `retries` and `retrySeconds` apply to `llm`,
 * `agent` and `command` blocks; `maxOutputTokens` and `cap` to `llm` and
 * `agent` blocks; `exit` to the three; `capUsd` is the run cap of the document.
 * @const WORKFLOW_LIMIT_RANGES
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export const WORKFLOW_LIMIT_RANGES = {
  timeoutMinutes: { min: 1, max: 600 },
  retries: { min: 0, max: 5 },
  retrySeconds: { min: 0, max: 3_600 },
  maxOutputTokens: { min: 1, max: 1_000_000 },
  capUsd: { min: 0.0001, max: 10_000 },
  documentCapUsd: { min: 0.0001, max: 100_000 },
  exit: { min: 1, max: 500 },
  atOnce: { min: 1, max: 8 },
  deadlineHours: { min: 0.1, max: 720 },
  approvals: { min: 1, max: 5 },
} as const;

/** Tries after a failure when `retries` is absent. */
export const DEFAULT_RETRIES = 0;
/** Wait between tries in seconds when `retrySeconds` is absent. */
export const DEFAULT_RETRY_SECONDS = 30;
/** Minutes a `command` block may run when `timeoutMinutes` is absent. */
export const DEFAULT_COMMAND_MINUTES = 10;
/** Blocks a `parallel` runs at the same time when `atOnce` is absent. */
export const DEFAULT_PARALLEL_AT_ONCE = 4;
/** What a gate does when its time passes and `onDeadline` is absent. */
export const DEFAULT_ON_DEADLINE = "remind";
/** Approvals a gate asks for when `approvals` is absent. */
export const DEFAULT_APPROVALS = 1;

/**
 * @description The effective limits of one block
 * @summary Values outside their range are read as absent, so the executor
 * falls back to the defaults of {@link WORKFLOW_LIMIT_RANGES}; the validation
 * reports them through {@link limitProblems}.
 * @interface WorkflowLimits
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowLimits {
  minutes?: number;
  retries: number;
  retrySeconds: number;
  maxOutputTokens?: number;
  capUsd?: number;
  exit?: string;
  /** What happens when the block reaches its cap: stop (default) or try once with the main model. */
  onCap?: "stop" | "main";
}

/**
 * @description One limit field of a block that is outside its range
 * @interface WorkflowLimitProblem
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowLimitProblem {
  field:
    | "timeoutMinutes"
    | "retries"
    | "retrySeconds"
    | "maxOutputTokens"
    | "cap"
    | "exit"
    | "onCap"
    | "deadlineHours"
    | "onDeadline"
    | "approvals";
  message: string;
}

/**
 * @description The gate settings of a `human` block as the executor reads them
 * @summary Values outside their range are read as absent; validation reports
 * them through {@link limitProblems}. `deadlineHours` absent waits with no
 * limit, `onDeadline` defaults to `remind` and `approvals` to 1.
 * @interface WorkflowGateConfig
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface WorkflowGateConfig {
  deadlineHours?: number;
  onDeadline: "remind" | "reject";
  approvals: number;
}

const LIMIT_KINDS: readonly BlockKind[] = ["llm", "agent", "command"];
const TOKEN_KINDS: readonly BlockKind[] = ["llm", "agent"];

/**
 * @description The settings of a human gate as the executor reads them
 * @summary Reads `config.deadlineHours` (0.1 to 720, absent waits with no
 * limit), `config.onDeadline` (`remind` or `reject`, default `remind`) and
 * `config.approvals` (1 to 5, default 1). A value outside its range reads as
 * absent; other block kinds read the defaults.
 * @param {Pick<WorkflowBlock, "kind" | "config">} [block] - the block whose config is read.
 * @return {WorkflowGateConfig} the effective gate settings.
 * @function gateOf
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function gateOf(
  block: Pick<WorkflowBlock, "kind" | "config"> | undefined
): WorkflowGateConfig {
  const defaults: WorkflowGateConfig = {
    onDeadline: DEFAULT_ON_DEADLINE,
    approvals: DEFAULT_APPROVALS,
  };
  if (block?.kind !== "human") return defaults;
  const config = (block.config ?? {}) as Record<string, unknown>;
  const gate: WorkflowGateConfig = { ...defaults };
  const deadline = parseLimitNumber(config["deadlineHours"]);
  if (deadline !== undefined && inRange(deadline, WORKFLOW_LIMIT_RANGES.deadlineHours)) {
    gate.deadlineHours = deadline;
  }
  const onDeadline = config["onDeadline"];
  if (onDeadline === "remind" || onDeadline === "reject") {
    gate.onDeadline = onDeadline;
  }
  const approvals = parseLimitNumber(config["approvals"]);
  if (
    approvals !== undefined &&
    Number.isInteger(approvals) &&
    inRange(approvals, WORKFLOW_LIMIT_RANGES.approvals)
  ) {
    gate.approvals = approvals;
  }
  return gate;
}

/**
 * @description The instant a gate waiting since `since` becomes due
 * @summary Adds `deadlineHours` to `since` in milliseconds, rounded to the
 * nearest millisecond.
 * @param {number} since - the time the gate began to wait.
 * @param {number} deadlineHours - hours the gate waits.
 * @return {number} the due instant in epoch milliseconds.
 * @function gateDueAt
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function gateDueAt(since: number, deadlineHours: number): number {
  return since + Math.round(deadlineHours * 3_600_000);
}

/**
 * @description Read a limit written as a number or as text
 * @summary Accepts numbers and texts with a currency sign, thousands commas
 * and blanks, such as `"2,000"`, `"$0.05"` and `"0.05"`.
 * @param {unknown} value - the configured value.
 * @return {number | undefined} the number, or `undefined` when unreadable.
 * @function parseLimitNumber
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function parseLimitNumber(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim().replace(/[$,\s]/g, "");
  if (!cleaned || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return undefined;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function inRange(value: number, range: { min: number; max: number }): boolean {
  return value >= range.min && value <= range.max;
}

function present(raw: Record<string, unknown>, key: string): boolean {
  const value = raw[key];
  return value !== undefined && value !== null && !(typeof value === "string" && !value.trim().length);
}

/**
 * @description How many blocks a `parallel` runs at the same time
 * @summary `config.atOnce`, a whole number from 1 to 8; 4 when absent or
 * outside the range. Other kinds read as 4.
 * @param {Pick<WorkflowBlock, "kind" | "config">} [block] - the parallel block.
 * @return {number} the number of blocks that may run together below it.
 * @function atOnceOf
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function atOnceOf(
  block: Pick<WorkflowBlock, "kind" | "config"> | undefined
): number {
  if (block?.kind !== "parallel") return DEFAULT_PARALLEL_AT_ONCE;
  const config = (block.config ?? {}) as Record<string, unknown>;
  const parsed = parseLimitNumber(config["atOnce"]);
  if (
    parsed === undefined ||
    !Number.isInteger(parsed) ||
    !inRange(parsed, WORKFLOW_LIMIT_RANGES.atOnce)
  ) {
    return DEFAULT_PARALLEL_AT_ONCE;
  }
  return parsed;
}

/**
 * @description The limits of a block as the executor reads them
 * @param {WorkflowBlock} block - the block whose `config` is read.
 * @return {WorkflowLimits} the effective limits with their defaults.
 * @function limitsOf
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function limitsOf(block: Pick<WorkflowBlock, "kind" | "config"> | undefined): WorkflowLimits {
  const kind = block?.kind;
  const config = (block?.config ?? {}) as Record<string, unknown>;
  const limits: WorkflowLimits = {
    retries: DEFAULT_RETRIES,
    retrySeconds: DEFAULT_RETRY_SECONDS,
  };
  if (!kind || !LIMIT_KINDS.includes(kind)) return limits;
  const timeout = parseLimitNumber(config["timeoutMinutes"]);
  if (timeout !== undefined && inRange(timeout, WORKFLOW_LIMIT_RANGES.timeoutMinutes)) {
    limits.minutes = timeout;
  }
  const retries = parseLimitNumber(config["retries"]);
  if (retries !== undefined && inRange(retries, WORKFLOW_LIMIT_RANGES.retries)) {
    limits.retries = Math.trunc(retries);
  }
  const retrySeconds = parseLimitNumber(config["retrySeconds"]);
  if (retrySeconds !== undefined && inRange(retrySeconds, WORKFLOW_LIMIT_RANGES.retrySeconds)) {
    limits.retrySeconds = retrySeconds;
  }
  const exit = config["exit"];
  if (typeof exit === "string") {
    const trimmed = exit.trim();
    if (trimmed.length >= WORKFLOW_LIMIT_RANGES.exit.min && trimmed.length <= WORKFLOW_LIMIT_RANGES.exit.max) {
      limits.exit = trimmed;
    }
  }
  if (TOKEN_KINDS.includes(kind)) {
    const maxOutput = parseLimitNumber(config["maxOutputTokens"]);
    if (maxOutput !== undefined && inRange(maxOutput, WORKFLOW_LIMIT_RANGES.maxOutputTokens)) {
      limits.maxOutputTokens = Math.trunc(maxOutput);
    }
    const cap = parseLimitNumber(config["cap"]);
    if (cap !== undefined && inRange(cap, WORKFLOW_LIMIT_RANGES.capUsd)) {
      limits.capUsd = cap;
    }
    const onCap = config["onCap"];
    if (onCap === "stop" || onCap === "main") {
      limits.onCap = onCap;
    }
  }
  return limits;
}

function numberProblem(
  field: WorkflowLimitProblem["field"],
  value: unknown,
  range: { min: number; max: number }
): WorkflowLimitProblem | undefined {
  const parsed = parseLimitNumber(value);
  if (parsed !== undefined && inRange(parsed, range)) return undefined;
  return {
    field,
    message: `${field} must be a number between ${range.min} and ${range.max}`,
  };
}

/**
 * @description List the limits of a block that are outside their range
 * @summary Fields not written on the block, or empty, are absent and valid.
 * @param {WorkflowBlock} block - the block to check.
 * @return {WorkflowLimitProblem[]} one problem per invalid field.
 * @function limitProblems
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function limitProblems(
  block: Pick<WorkflowBlock, "kind" | "config"> | undefined
): WorkflowLimitProblem[] {
  const kind = block?.kind;
  if (kind === "human") {
    const config = (block?.config ?? {}) as Record<string, unknown>;
    const problems: WorkflowLimitProblem[] = [];
    if (present(config, "deadlineHours")) {
      const problem = numberProblem(
        "deadlineHours",
        config["deadlineHours"],
        WORKFLOW_LIMIT_RANGES.deadlineHours
      );
      if (problem) problems.push(problem);
    }
    if (present(config, "approvals")) {
      const range = WORKFLOW_LIMIT_RANGES.approvals;
      const parsed = parseLimitNumber(config["approvals"]);
      if (parsed === undefined || !Number.isInteger(parsed) || !inRange(parsed, range)) {
        problems.push({
          field: "approvals",
          message: `approvals must be a whole number between ${range.min} and ${range.max}`,
        });
      }
    }
    if (present(config, "onDeadline")) {
      const onDeadline = config["onDeadline"];
      if (onDeadline !== "remind" && onDeadline !== "reject") {
        problems.push({
          field: "onDeadline",
          message: 'onDeadline must be "remind" or "reject"',
        });
      }
    }
    return problems;
  }
  if (!kind || !LIMIT_KINDS.includes(kind)) return [];
  const config = (block?.config ?? {}) as Record<string, unknown>;
  const problems: WorkflowLimitProblem[] = [];
  const numeric: Array<[WorkflowLimitProblem["field"], { min: number; max: number }]> = [
    ["timeoutMinutes", WORKFLOW_LIMIT_RANGES.timeoutMinutes],
    ["retries", WORKFLOW_LIMIT_RANGES.retries],
    ["retrySeconds", WORKFLOW_LIMIT_RANGES.retrySeconds],
  ];
  if (TOKEN_KINDS.includes(kind)) {
    numeric.push(["maxOutputTokens", WORKFLOW_LIMIT_RANGES.maxOutputTokens]);
    numeric.push(["cap", WORKFLOW_LIMIT_RANGES.capUsd]);
  }
  for (const [field, range] of numeric) {
    if (!present(config, field)) continue;
    const problem = numberProblem(field, config[field], range);
    if (problem) problems.push(problem);
  }
  if (present(config, "exit")) {
    const exit = config["exit"];
    const valid =
      typeof exit === "string" &&
      exit.trim().length >= WORKFLOW_LIMIT_RANGES.exit.min &&
      exit.trim().length <= WORKFLOW_LIMIT_RANGES.exit.max;
    if (!valid) {
      problems.push({
        field: "exit",
        message: `exit must be text of 1 to ${WORKFLOW_LIMIT_RANGES.exit.max} characters`,
      });
    }
  }
  if (TOKEN_KINDS.includes(kind) && present(config, "onCap")) {
    const onCap = config["onCap"];
    if (onCap !== "stop" && onCap !== "main") {
      problems.push({
        field: "onCap",
        message: 'onCap must be "stop" or "main"',
      });
    }
  }
  return problems;
}
