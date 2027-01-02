/**
 * @module harness-prompt-studio/ui/helpers/evaluators
 * @description Icons and labels of the Prompt Studio evaluator kinds and evaluation results.
 * @summary One map owns the icon of every one of the thirteen kinds and of every evaluation status,
 * shared by the evaluator list and the completion card.
 */
import { evaluatorRule, type EvaluatorRuleTranslator } from "../../shared/evaluators";
import type { PromptStudioEvaluationState } from "../../shared/contracts";

/** Icon name of each evaluator kind. */
export const PROMPT_STUDIO_EVALUATOR_ICONS: Readonly<Record<string, string>> = {
  length: "ruler",
  regex: "regex",
  boolean: "checkbox",
  text: "cursor-text",
  number: "number",
  json: "json",
  format: "file-text",
  judge: "robot",
  time: "clock",
  external: "globe",
  schema: "schema",
  cost: "coin",
  code: "code",
};

/** Icon name of each evaluation status. */
export const PROMPT_STUDIO_EVALUATION_STATUS_ICONS: Readonly<Record<string, string>> = {
  running: "loader-2",
  passed: "circle-check",
  failed: "cancel",
  error: "alert-triangle",
};

/** Icon name of one evaluator kind; a circle for an unknown kind. */
export function promptStudioEvaluatorIcon(kind: string): string {
  return PROMPT_STUDIO_EVALUATOR_ICONS[kind] ?? "circle";
}

/** Icon name of one evaluation status. */
export function promptStudioEvaluationStatusIcon(status: string): string {
  return PROMPT_STUDIO_EVALUATION_STATUS_ICONS[status] ?? "circle";
}

/** Translation key of one evaluation status. */
export function promptStudioEvaluationStatusKey(status: string): string {
  return `harness.promptStudio.evaluators.status.${status}`;
}

/** Translation key of one evaluator kind name. */
export function promptStudioEvaluatorKindKey(kind: string): string {
  return `harness.promptStudio.evaluators.kinds.${kind}`;
}

/** Rule in words of one frozen evaluation result; with a translator the line follows its language. */
export function promptStudioEvaluationRule(
  entry: PromptStudioEvaluationState,
  translate?: EvaluatorRuleTranslator
): string {
  if (entry.config !== undefined) {
    return evaluatorRule(entry.kind ?? "", entry.config, translate);
  }
  if (entry.rule) return entry.rule;
  return evaluatorRule(entry.kind ?? "", entry.config, translate);
}

/** One-line tooltip of a frozen evaluation result: type, name, rule, status and reason. */
export function promptStudioEvaluationTooltip(
  entry: PromptStudioEvaluationState,
  translate: EvaluatorRuleTranslator
): string {
  const kindKey = promptStudioEvaluatorKindKey(entry.kind ?? "");
  const type = translate(kindKey);
  const status = translate(promptStudioEvaluationStatusKey(entry.status));
  const parts = [
    `${type}: ${entry.evaluatorName ?? entry.evaluatorId}`,
    promptStudioEvaluationRule(entry, translate),
    status,
  ];
  if (entry.reason) parts.push(entry.reason);
  return parts.join(" · ");
}
