/**
 * @module harness-prompt-studio/backend/services/evaluations
 * @description Evaluation of a finished completion and restart recovery
 * @summary When a completion reaches `done`, one `running` result is set per enabled evaluator
 * of the prompt (a disabled evaluator is not run and stores no result); every evaluator starts at
 * once, each finishes on its own with its own `passed`, `failed` or `error` status, the result
 * freezes the evaluator name, kind, config and version number, and every state change publishes
 * `changed()` with no piece on the prompt's `PromptStudio` item. Judge (LLM) evaluators run one
 * after another, so each one's cost is recorded before the next asks the budget gate; the other
 * kinds stay concurrent. A server start sets every result left `running` to `error` with reason
 * `interrupted`.
 */
import type { PromptStudioEvaluationState } from "../../shared/contracts.js";
import { cloneEvaluatorConfig } from "../../shared/evaluators.js";
import { PromptStudioCompletion } from "../../shared/models/PromptStudioCompletion.js";
import { emitPromptStudioChanged } from "../updates/PromptStudioSource.js";
import { evaluateEvaluator, type EvaluatorInput } from "./evaluator-types.js";
import { enabledEvaluators } from "./evaluators.js";
import type { PromptStudioService } from "./PromptStudioService.js";

/** The evaluations of a completion, copied so stored rows are never mutated in place. */
function evaluationsOf(row: PromptStudioCompletion | undefined): PromptStudioEvaluationState[] {
  return (row?.evaluations ?? []).map((entry) => ({ ...entry }));
}

/**
 * @description Run the enabled evaluators of a prompt on a done completion
 * @summary Writes one `running` result per enabled evaluator and publishes it first, then runs
 * the non-judge evaluators concurrently and the judge (LLM) evaluators one after another, and
 * stores each evaluator's own final status, reason and score. Every write runs in the
 * per-completion queue and announces the prompt. Failures are captured into an `error` result
 * and never reject.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} completionId - the completed completion.
 * @param {() => void} emit - announces a change of the prompt (`PromptStudio` update source).
 * @return {Promise<void>}
 * @function runCompletionEvaluations
 */
export async function runCompletionEvaluations(
  studio: PromptStudioService,
  completionId: string,
  emit: (promptId: string) => void
): Promise<void> {
  const initial = await studio.readCompletion(completionId);
  if (!initial || initial.status !== "done") return;
  const evaluators = await enabledEvaluators(studio, initial.promptId);
  if (!evaluators.length) return;
  const pending: PromptStudioEvaluationState[] = evaluators.map((runtime) => ({
    evaluatorId: runtime.id,
    versionId: runtime.versionId,
    status: "running",
    evaluatorName: runtime.name,
    kind: runtime.kind,
    configVersion: runtime.configVersion,
    config: cloneEvaluatorConfig(runtime.rawConfig),
    rule: runtime.rule,
  }));
  const started = await studio.withCompletionQueue(completionId, async () => {
    const current = await studio.readCompletion(completionId);
    if (!current || current.status !== "done") return undefined;
    return studio.updateCompletion(
      new PromptStudioCompletion({
        ...current,
        evaluations: pending,
        updatedAt: Date.now(),
      })
    );
  });
  if (!started) return;
  await studio.markVersionsUsed(
    evaluators.map((runtime) => runtime.versionId).filter((id) => id.length)
  );
  emit(started.promptId);
  const input: EvaluatorInput = {
    output: started.output ?? "",
    durationMs: started.durationMs,
    cost: started.cost,
    currency: started.currency,
    priceKnown: started.priceKnown,
    projectId: started.projectId,
    sent: started.sent ?? [],
    variables: started.variables ?? [],
  };
  const runOne = async (runtime: (typeof evaluators)[number]): Promise<void> => {
    let outcome;
    if (!runtime.config) {
      outcome = {
        status: "error" as const,
        reason: `The stored config of evaluator "${runtime.name}" does not match its kind`,
        score: undefined as number | undefined,
      };
    } else {
      try {
        outcome = await evaluateEvaluator(
          {
            id: runtime.id,
            kind: runtime.kind,
            config: runtime.config,
          },
          input
        );
      } catch (error: unknown) {
        outcome = {
          status: "error" as const,
          reason: error instanceof Error ? error.message : String(error),
          score: undefined,
        };
      }
    }
    const finished = await studio.withCompletionQueue(completionId, async () => {
      const current = await studio.readCompletion(completionId);
      if (!current) return undefined;
      const evaluations = evaluationsOf(current);
      const target = evaluations.find(
        (entry) => entry.evaluatorId === runtime.id
      );
      if (!target) return undefined;
      target.status = outcome.status;
      if (outcome.reason !== undefined) target.reason = outcome.reason;
      else delete target.reason;
      if (typeof outcome.score === "number") target.score = outcome.score;
      else delete target.score;
      return studio.updateCompletion(
        new PromptStudioCompletion({
          ...current,
          evaluations,
          updatedAt: Date.now(),
        })
      );
    });
    if (finished) emit(finished.promptId);
  };
  // Judge checks call a model and record a cost row; run them one after another so the next one
  // asks the budget gate with the cost of the one before. The other kinds stay concurrent.
  const judges = evaluators.filter((runtime) => runtime.kind === "judge");
  const others = evaluators.filter((runtime) => runtime.kind !== "judge");
  await Promise.all([
    (async () => {
      for (const runtime of judges) await runOne(runtime);
    })(),
    ...others.map((runtime) => runOne(runtime)),
  ]);
}

/**
 * @description Set every evaluation result left `running` to `error` with reason `interrupted`
 * @summary Runs once per boot before the server listens, over every stored completion.
 * @param {PromptStudioService} studio - the owning service.
 * @param {(promptId: string) => void} [emit] - announces changed prompts.
 * @return {Promise<number>} how many completions were changed.
 * @function interruptRunningEvaluations
 */
export async function interruptRunningEvaluations(
  studio: PromptStudioService,
  emit?: (promptId: string) => void
): Promise<number> {
  const rows = await studio.allCompletions();
  let changed = 0;
  for (const row of rows) {
    const evaluations = evaluationsOf(row);
    let touched = false;
    for (const entry of evaluations) {
      if (entry.status !== "running") continue;
      entry.status = "error";
      entry.reason = "interrupted";
      touched = true;
    }
    if (!touched) continue;
    await studio.updateCompletion(
      new PromptStudioCompletion({
        ...row,
        evaluations,
        updatedAt: Date.now(),
      })
    );
    changed += 1;
    emit?.(row.promptId);
  }
  return changed;
}

/** Re-exported for tests that want the update channel name. */
export { emitPromptStudioChanged };
