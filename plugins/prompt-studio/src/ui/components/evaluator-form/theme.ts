/**
 * @module harness-prompt-studio/ui/components/evaluator-form/theme
 * @description Theme, option lists and draft shapes of the Prompt Studio evaluator form.
 */
import type {
  PromptStudioExternalConfig,
  PromptStudioFormat,
  PromptStudioJudgeConfig,
  PromptStudioJsonRoot,
  PromptStudioLengthUnit,
  PromptStudioTextMode,
  PromptStudioTimeUnit,
} from "../../../shared/evaluators";

/**
 * @description Class slots of the evaluator form
 * @interface IHarnessPromptStudioEvaluatorFormTheme
 * @property {string} root - the form column.
 * @property {string} meta - the version and executed line of an edit.
 * @property {string} version - the config version text.
 * @property {string} executed - the executed mark.
 * @property {string} pending - the not executed mark.
 * @property {string} fields - the field column.
 * @property {string} row - one row of two fields.
 * @property {string} rowThree - one row of three fields (a length bound with its own unit).
 * @property {string} field - one field block.
 * @property {string} label - visible label of a non-library field such as the judge model picker.
 * @property {string} rubric - the rubric of a judge evaluator.
 * @property {string} rubricRow - one rubric criterion row.
 * @property {string} error - the refusal text.
 * @property {string} notice - the stale-tab notice.
 * @property {string} confirm - the confirmation box text.
 */
export interface IHarnessPromptStudioEvaluatorFormTheme {
  readonly root: string;
  readonly meta: string;
  readonly version: string;
  readonly executed: string;
  readonly pending: string;
  readonly fields: string;
  readonly row: string;
  readonly rowThree: string;
  readonly field: string;
  readonly label: string;
  readonly rubric: string;
  readonly rubricRow: string;
  readonly error: string;
  readonly notice: string;
  readonly confirm: string;
}

/**
 * @description Theme of the evaluator form
 * @const harnessPromptStudioEvaluatorFormTheme
 * @type {IHarnessPromptStudioEvaluatorFormTheme}
 */
export const harnessPromptStudioEvaluatorFormTheme = {
  root: "flex w-full min-w-0 flex-col gap-3 text-sm text-[var(--dcf-harness-fg)]",
  meta: "flex min-w-0 flex-wrap items-center gap-2 text-xs",
  version: "text-[var(--dcf-harness-fg-muted)]",
  executed: "font-medium text-success-600 dark:text-success-400",
  pending: "font-medium text-[var(--dcf-harness-fg-muted)]",
  fields: "flex w-full min-w-0 flex-col gap-3",
  row: "grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2",
  rowThree: "grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-3",
  field: "flex min-w-0 flex-1 flex-col gap-1",
  label: "text-xs font-medium text-[var(--dcf-harness-fg-muted)]",
  rubric: "flex w-full min-w-0 flex-col gap-2",
  rubricRow: "flex w-full min-w-0 items-end gap-2",
  error: "m-0 text-sm text-error-600 dark:text-error-400",
  notice: "m-0 rounded-md bg-[var(--dcf-harness-bg-2)] p-2 text-xs text-[var(--dcf-harness-fg)]",
  confirm: "m-0 text-sm text-[var(--dcf-harness-fg)]",
} as const satisfies IHarnessPromptStudioEvaluatorFormTheme;

/** Draft of the text evaluator fields. */
export interface IEvaluatorTextDraft {
  negate: boolean;
  mode: PromptStudioTextMode;
  caseSensitive: boolean;
  text: string;
}

/** Draft of the length evaluator fields; every bound keeps its own unit. */
export interface IEvaluatorLengthDraft {
  minOp: "none" | ">" | ">=";
  minValue: string;
  minUnit: PromptStudioLengthUnit;
  maxOp: "none" | "<" | "<=";
  maxValue: string;
  maxUnit: PromptStudioLengthUnit;
  exactOn: boolean;
  exactValue: string;
  exactUnit: PromptStudioLengthUnit;
}

/** Draft of the number evaluator fields. */
export interface IEvaluatorNumberDraft {
  value: string;
  minOp: "none" | ">" | ">=";
  minValue: string;
  maxOp: "none" | "<" | "<=";
  maxValue: string;
}

/** Draft of the regex evaluator fields. */
export interface IEvaluatorRegexDraft {
  pattern: string;
  negate: boolean;
}

/** Draft of the schema evaluator fields. */
export interface IEvaluatorSchemaDraft {
  requiredKeys: string;
}

/** One rubric criterion being edited. */
export interface IEvaluatorCriterionDraft {
  criterion: string;
  weight: string;
}

/** Draft of the judge (LLM) evaluator fields. */
export interface IEvaluatorJudgeDraft {
  provider: string;
  model: string;
  rubric: IEvaluatorCriterionDraft[];
  threshold: string;
}

/** Draft of the boolean evaluator fields. */
export interface IEvaluatorBooleanDraft {
  expected: "" | "true" | "false";
}

/** Draft of the JSON evaluator fields. */
export interface IEvaluatorJsonDraft {
  rootType: PromptStudioJsonRoot;
}

/** Draft of the format evaluator fields. */
export interface IEvaluatorFormatDraft {
  format: PromptStudioFormat;
}

/** Draft of the time evaluator fields. */
export interface IEvaluatorTimeDraft {
  maxOp: "<" | "<=";
  maxValue: string;
  minOp: "none" | ">" | ">=";
  minValue: string;
  unit: PromptStudioTimeUnit;
}

/** Draft of the cost evaluator fields. */
export interface IEvaluatorCostDraft {
  maxOp: "<" | "<=";
  maxValue: string;
  currency: string;
}

/** Draft of the external evaluator fields. */
export interface IEvaluatorExternalDraft {
  url: string;
  timeoutSeconds: string;
}

/** Draft of the code evaluator fields. */
export interface IEvaluatorCodeDraft {
  code: string;
}

/** Draft of every kind's configuration. */
export interface IEvaluatorConfigDraft {
  text: IEvaluatorTextDraft;
  length: IEvaluatorLengthDraft;
  number: IEvaluatorNumberDraft;
  regex: IEvaluatorRegexDraft;
  schema: IEvaluatorSchemaDraft;
  judge: IEvaluatorJudgeDraft;
  boolean: IEvaluatorBooleanDraft;
  json: IEvaluatorJsonDraft;
  format: IEvaluatorFormatDraft;
  time: IEvaluatorTimeDraft;
  cost: IEvaluatorCostDraft;
  external: IEvaluatorExternalDraft;
  code: IEvaluatorCodeDraft;
}

/** Draft of the whole evaluator form. */
export interface IPromptStudioEvaluatorFormDraft {
  name: string;
  description: string;
  kind: string;
  config: IEvaluatorConfigDraft;
}

/** Default draft of a new evaluator. */
export function defaultEvaluatorDraft(): IPromptStudioEvaluatorFormDraft {
  return {
    name: "",
    description: "",
    kind: "",
    config: {
      text: { negate: false, mode: "contains", caseSensitive: false, text: "" },
      length: {
        minOp: "none",
        minValue: "",
        minUnit: "tokens",
        maxOp: "<=",
        maxValue: "100",
        maxUnit: "tokens",
        exactOn: false,
        exactValue: "",
        exactUnit: "tokens",
      },
      number: { value: "", minOp: "none", minValue: "", maxOp: "none", maxValue: "" },
      regex: { pattern: "", negate: false },
      schema: { requiredKeys: "" },
      judge: {
        provider: "",
        model: "",
        rubric: [{ criterion: "", weight: "1" }],
        threshold: "4",
      },
      boolean: { expected: "" },
      json: { rootType: "any" },
      format: { format: "yaml" },
      time: { maxOp: "<=", maxValue: "5000", minOp: "none", minValue: "", unit: "ms" },
      cost: { maxOp: "<=", maxValue: "", currency: "USD" },
      external: { url: "", timeoutSeconds: "10" },
      code: { code: "" },
    },
  };
}

/** A number from typed text; blank or malformed yields NaN so validation reports it. */
export function draftNumber(text: string): number {
  const trimmed = text.trim();
  if (!trimmed.length) return Number.NaN;
  return Number(trimmed);
}

/** Config for the external evaluator draft. */
export function externalConfigFromDraft(draft: IEvaluatorExternalDraft): PromptStudioExternalConfig {
  return { url: draft.url.trim(), timeoutSeconds: draftNumber(draft.timeoutSeconds) };
}

/** Config for the judge evaluator draft; blank optional values stay visible to validation. */
export function judgeConfigFromDraft(draft: IEvaluatorJudgeDraft): PromptStudioJudgeConfig {
  return {
    provider: draft.provider.trim(),
    model: draft.model.trim(),
    rubric: draft.rubric.map((entry) => ({
      criterion: entry.criterion,
      weight: draftNumber(entry.weight),
    })),
    threshold: draftNumber(draft.threshold),
  };
}

/** Whether the draft of one kind holds the initial rubric row only. */
export function rubricRowCount(draft: IEvaluatorJudgeDraft): number {
  return draft.rubric.length;
}
