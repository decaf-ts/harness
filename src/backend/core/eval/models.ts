import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  list,
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

/**
 * @description Kind of target an eval suite measures.
 * @summary An `agent` suite scores an {@link AgentProfile}, a `workflow_node`
 * suite scores one LLM block of a workflow document, and a `prompt` suite
 * scores a standalone prompt owned by the suite itself.
 * @typedef {('agent'|'workflow_node'|'prompt')} EvalTargetKind
 * @category Evals
 */
export type EvalTargetKind = "agent" | "workflow_node" | "prompt";

/**
 * @description Gate policy applied when a run regresses against its baseline.
 * @summary `block` fails publish, `warn` records the regression, and `off`
 * disables gating for exploratory runs.
 * @typedef {('block'|'warn'|'off')} EvalGatePolicy
 * @category Evals
 */
export type EvalGatePolicy = "block" | "warn" | "off";

/**
 * @description Lifecycle state of one eval run.
 * @typedef {('queued'|'running'|'passed'|'failed'|'error')} EvalRunStatus
 * @category Evals
 */
export type EvalRunStatus = "queued" | "running" | "passed" | "failed" | "error";

/**
 * @description Built-in grader kinds a suite may reference.
 * @summary `exact` compares trimmed strings, `contains` checks substring
 * inclusion, `regex` applies a pattern, `schema` validates a JSON object's
 * required keys, and `llm-judge` is resolved against a plugin-contributed
 * grader and skipped when none is registered.
 * @typedef {('exact'|'contains'|'regex'|'schema'|'llm-judge'|'custom')} EvalGraderKind
 * @category Evals
 */
export type EvalGraderKind =
  | "exact"
  | "contains"
  | "regex"
  | "schema"
  | "llm-judge"
  | "custom";

/**
 * @description Per-grader score recorded for one case.
 * @interface EvalGraderScore
 * @category Evals
 */
export interface EvalGraderScore {
  graderId: string;
  kind: EvalGraderKind;
  weight: number;
  score: number;
  passed: boolean;
  reason?: string;
}

/**
 * @description Persisted eval suite (target + frozen dataset + graders + gate).
 * @class EvalSuite
 * @extends Model
 * @category Evals
 */
@table("harness_eval_suites")
@model()
export class EvalSuite extends Model {
  constructor(data?: ModelArg<EvalSuite>) {
    super(data);
  }

  @pk()
  id!: string;

  @prop()
  @column("project_id")
  projectId?: string;

  @required()
  @column()
  title!: string;

  @prop()
  @column()
  description?: string;

  @required()
  @column("target_kind")
  targetKind!: EvalTargetKind;

  @prop()
  @column("target_id")
  targetId?: string;

  @prop()
  @column("prompt")
  prompt?: string;

  @required()
  @column("dataset_id")
  datasetId!: string;

  @required()
  @column("dataset_revision")
  datasetRevision!: string;

  /** Ordered grader descriptors referenced by this suite. */
  @required()
  @list(() => Object)
  @column("graders")
  graders!: EvalGraderSpec[];

  @prop()
  @column("baseline_run_id")
  baselineRunId?: string;

  @prop()
  @column("regression_threshold")
  regressionThreshold!: number;

  @prop()
  @column("gate_policy")
  gatePolicy!: EvalGatePolicy;

  @prop()
  @column("schedule")
  schedule?: string;

  @prop()
  @column("created_at")
  createdAt!: number;

  @prop()
  @column("updated_at")
  updatedAt!: number;
}

/**
 * @description One grader configured on a suite.
 * @summary `config` carries kind-specific options (for example a `schema`
 * grader's `requiredKeys` or a `regex` grader's `pattern`).
 * @interface EvalGraderSpec
 * @category Evals
 */
export interface EvalGraderSpec {
  id: string;
  kind: EvalGraderKind;
  weight?: number;
  config?: Record<string, unknown>;
}

/**
 * @description Context one grader score may read
 * @interface EvalScoreContext
 * @category Evals
 */
export interface EvalScoreContext {
  /** Core project of the scored work; the LLM judge asks the call gate and records cost under it. */
  projectId?: string;
  /** Messages sent to the model, marked as data for the LLM judge. */
  sent?: unknown;
  /** Variables of the work, marked as data for the LLM judge. */
  variables?: Record<string, string>;
  /** Caller-chosen run id for the call gate. */
  runId?: string;
}

/**
 * @description Outcome of scoring one grader
 * @summary `status` is `passed`, `failed` or `error`; an error is a grader that could not run
 * (timeout, invalid pattern, failed or unparseable judge call, refused call gate).
 * @interface EvalScoreResult
 * @category Evals
 */
export interface EvalScoreResult {
  score: number;
  passed: boolean;
  status: "passed" | "failed" | "error";
  reason?: string;
}

/**
 * @description Persisted dataset case bound to a suite.
 * @class EvalCase
 * @extends Model
 * @category Evals
 */
@table("harness_eval_cases")
@model()
export class EvalCase extends Model {
  constructor(data?: ModelArg<EvalCase>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column("suite_id")
  suiteId!: string;

  @required()
  @column("dataset_revision")
  datasetRevision!: string;

  @prop()
  @column("order")
  order!: number;

  @required()
  @column("input")
  input!: string;

  /** Expected output; a string or JSON-encoded value. */
  @prop()
  @column("expected")
  expected?: string;

  /**
   * Recorded actual output for offline/fixture runs.
   * @summary When present, a run scores this value instead of invoking a live
   * provider, so the same frozen dataset can be reconciled deterministically.
   */
  @prop()
  @column("output")
  output?: string;

  @prop()
  @list(() => String)
  @column("tags")
  tags?: string[];

  @prop()
  @column("created_at")
  createdAt!: number;
}

/**
 * @description Persisted eval run over one suite.
 * @class EvalRun
 * @extends Model
 * @category Evals
 */
@table("harness_eval_runs")
@model()
export class EvalRun extends Model {
  constructor(data?: ModelArg<EvalRun>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column("suite_id")
  suiteId!: string;

  @required()
  @column("dataset_revision")
  datasetRevision!: string;

  @required()
  @column("status")
  status!: EvalRunStatus;

  @prop()
  @column("model")
  model?: string;

  @prop()
  @column("provider")
  provider?: string;

  @prop()
  @column("pass_rate")
  passRate!: number;

  @prop()
  @column("weighted_score")
  weightedScore!: number;

  @prop()
  @column("gate")
  gate?: "pass" | "fail" | "warn" | "off";

  @prop()
  @column("baseline_run_id")
  baselineRunId?: string;

  @prop()
  @column("delta_vs_baseline")
  deltaVsBaseline?: number;

  @prop()
  @column("total_cases")
  totalCases!: number;

  @prop()
  @column("passed_cases")
  passedCases!: number;

  @prop()
  @column("failed_cases")
  failedCases!: number;

  @prop()
  @column("error")
  error?: string;

  @prop()
  @column("started_at")
  startedAt!: number;

  @prop()
  @column("finished_at")
  finishedAt?: number;
}

/**
 * @description Persisted per-case result for one run.
 * @class EvalCaseResult
 * @extends Model
 * @category Evals
 */
@table("harness_eval_case_results")
@model()
export class EvalCaseResult extends Model {
  constructor(data?: ModelArg<EvalCaseResult>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column("run_id")
  runId!: string;

  @required()
  @column("suite_id")
  suiteId!: string;

  @required()
  @column("case_id")
  caseId!: string;

  @prop()
  @column("input")
  input!: string;

  @prop()
  @column("expected")
  expected?: string;

  @prop()
  @column("output")
  output?: string;

  @required()
  @column("passed")
  passed!: boolean;

  @prop()
  @column("score")
  score!: number;

  @prop()
  @list(() => Object)
  @column("grader_scores")
  graderScores!: EvalGraderScore[];

  @prop()
  @column("reason")
  reason?: string;

  @prop()
  @column("duration_ms")
  durationMs!: number;
}

/**
 * @description Persisted prompt-variant comparison run.
 * @class PromptEvalRun
 * @extends Model
 * @category Evals
 */
@table("harness_prompt_evals")
@model()
export class PromptEvalRun extends Model {
  constructor(data?: ModelArg<PromptEvalRun>) {
    super(data);
  }

  @pk()
  id!: string;

  @prop()
  @column("suite_id")
  suiteId?: string;

  @prop()
  @column("dataset_revision")
  datasetRevision?: string;

  @required()
  @list(() => Object)
  @column("variants")
  variants!: PromptVariant[];

  @required()
  @list(() => Object)
  @column("results")
  results!: PromptVariantResult[];

  @prop()
  @column("created_at")
  createdAt!: number;
}

/**
 * @description One prompt variant under comparison.
 * @interface PromptVariant
 * @category Evals
 */
export interface PromptVariant {
  id: string;
  label: string;
  prompt: string;
  modelIds?: string[];
}

/**
 * @description One variant×model comparison result.
 * @interface PromptVariantResult
 * @category Evals
 */
export interface PromptVariantResult {
  variantId: string;
  modelId?: string;
  pass: number;
  score: number;
  deltaVsBaseline: number;
  regressions: { caseId: string; delta: number; reason: string }[];
}

/**
 * @description Public suite projection returned by the API.
 * @interface EvalSuiteView
 * @category Evals
 */
export interface EvalSuiteView {
  id: string;
  projectId?: string;
  title: string;
  description?: string;
  targetKind: EvalTargetKind;
  targetId?: string;
  prompt?: string;
  datasetId: string;
  datasetRevision: string;
  graders: EvalGraderSpec[];
  baselineRunId?: string;
  regressionThreshold: number;
  gatePolicy: EvalGatePolicy;
  schedule?: string;
  createdAt: number;
  updatedAt: number;
}

/**
 * @description Public case projection returned by the API.
 * @interface EvalCaseView
 * @category Evals
 */
export interface EvalCaseView {
  id: string;
  suiteId: string;
  datasetRevision: string;
  order: number;
  input: string;
  expected?: string;
  output?: string;
  tags?: string[];
  createdAt: number;
}

/**
 * @description Public run projection returned by the API.
 * @interface EvalRunView
 * @category Evals
 */
export interface EvalRunView {
  id: string;
  suiteId: string;
  datasetRevision: string;
  status: EvalRunStatus;
  model?: string;
  provider?: string;
  passRate: number;
  weightedScore: number;
  gate?: "pass" | "fail" | "warn" | "off";
  baselineRunId?: string;
  deltaVsBaseline?: number;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  error?: string;
  startedAt: number;
  finishedAt?: number;
}

/**
 * @description Public per-case result projection returned by the API.
 * @interface EvalCaseResultView
 * @category Evals
 */
export interface EvalCaseResultView {
  id: string;
  runId: string;
  suiteId: string;
  caseId: string;
  input: string;
  expected?: string;
  output?: string;
  passed: boolean;
  score: number;
  graderScores: EvalGraderScore[];
  reason?: string;
  durationMs: number;
}

/**
 * @description Request to create an eval suite.
 * @interface CreateEvalSuiteRequest
 * @category Evals
 */
export interface CreateEvalSuiteRequest {
  projectId?: string;
  title: string;
  description?: string;
  targetKind: EvalTargetKind;
  targetId?: string;
  prompt?: string;
  datasetId?: string;
  datasetRevision?: string;
  graders?: EvalGraderSpec[];
  baselineRunId?: string;
  regressionThreshold?: number;
  gatePolicy?: EvalGatePolicy;
  schedule?: string;
}

/**
 * @description Mutable eval-suite fields.
 * @interface UpdateEvalSuiteRequest
 * @category Evals
 */
export interface UpdateEvalSuiteRequest {
  projectId?: string;
  title?: string;
  description?: string;
  targetKind?: EvalTargetKind;
  targetId?: string;
  prompt?: string;
  datasetId?: string;
  datasetRevision?: string;
  graders?: EvalGraderSpec[];
  baselineRunId?: string;
  regressionThreshold?: number;
  gatePolicy?: EvalGatePolicy;
  schedule?: string;
}

/**
 * @description Request to run one suite.
 * @interface RunEvalSuiteRequest
 * @category Evals
 */
export interface RunEvalSuiteRequest {
  model?: string;
  provider?: string;
  baselineRunId?: string;
  /** Optional inline cases; when omitted the persisted suite cases are used. */
  cases?: EvalCaseInput[];
}

/**
 * @description One case supplied inline for a run.
 * @interface EvalCaseInput
 * @category Evals
 */
export interface EvalCaseInput {
  input: string;
  expected?: string;
  /** Recorded actual output for offline/fixture runs. */
  output?: string;
  tags?: string[];
}
