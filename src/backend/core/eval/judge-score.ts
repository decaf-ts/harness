/**
 * @module backend/core/eval/judge-score
 * @description Judge (LLM) grader of the eval scoring seam: builds the prompt from the rubric and
 * the data to judge, calls the judge provider through the call gate, records its cost and scores
 * the weighted mean on the 1 to 5 scale as `(mean - 1) / 4`.
 */
import { randomUUID } from "node:crypto";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import type { LlmSelector } from "../llm/LlmSelector";
import { redactSensitiveText } from "../llm/redaction";
import { EvalError } from "./errors";
import type { EvalGraderSpec, EvalScoreContext, EvalScoreResult } from "./models";
import {
  buildJudgePrompt,
  parseJudgeAnswer,
  weightedJudgeMean,
  type EvalJudgeCriterion,
  type EvalJudgeData,
} from "./judge";

function asString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** Usage of a judge answer, when it counted any token. */
function answerUsage(response: any): {
  inputTokens: number;
  outputTokens: number;
  totalTokens?: number;
} | undefined {
  const raw = response?.usage;
  if (!raw || typeof raw !== "object") return undefined;
  const usage = raw as {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    reasoningTokens?: number;
  };
  const counted =
    Number(usage.inputTokens ?? 0) +
    Number(usage.outputTokens ?? 0) +
    Number(usage.cacheReadTokens ?? 0) +
    Number(usage.cacheWriteTokens ?? 0) +
    Number(usage.reasoningTokens ?? 0);
  if (Math.max(counted, Number(usage.totalTokens ?? 0)) <= 0) return undefined;
  return {
    inputTokens: Number(usage.inputTokens ?? 0),
    outputTokens: Number(usage.outputTokens ?? 0),
    ...(usage.totalTokens !== undefined
      ? { totalTokens: Number(usage.totalTokens) }
      : {}),
  };
}

/**
 * @description Score one `llm-judge` grader through the judge provider and the call gate
 * @param {EvalGraderSpec} grader - the judge grader and its config.
 * @param {string} actual - the output under test.
 * @param {string} expected - the expected value.
 * @param {EvalScoreContext} [context] - project, sent messages and variables.
 * @param {...MaybeContextualArg<any>} args - trailing decaf context.
 * @return {Promise<EvalScoreResult>} score, passed, status and reason.
 * @function runJudgeScore
 */
export async function runJudgeScore(
  grader: EvalGraderSpec,
  actual: string,
  expected: string,
  context?: EvalScoreContext,
  ...args: MaybeContextualArg<any>
): Promise<EvalScoreResult> {

    const config = grader.config ?? {};
    const provider = typeof config["provider"] === "string" ? config["provider"].trim() : "";
    const model = typeof config["model"] === "string" ? config["model"].trim() : "";
    if (!provider || !model) {
      return {
        score: 0,
        passed: false,
        status: "error",
        reason: "the judge grader needs a configured provider and model",
      };
    }
    const rawRubric = config["rubric"];
    const rubric: EvalJudgeCriterion[] = Array.isArray(rawRubric)
      ? (rawRubric as Array<Record<string, unknown>>)
          .filter((entry) => entry && typeof entry === "object")
          .map((entry) => ({
            criterion: String(entry.criterion ?? ""),
            weight: Number(entry.weight ?? 1),
          }))
          .filter((entry) => entry.criterion.length > 0)
      : [];
    if (!rubric.length) {
      return {
        score: 0,
        passed: false,
        status: "error",
        reason: "the judge grader needs a rubric with at least one criterion",
      };
    }
    const rawThreshold = config["threshold"];
    const threshold =
      typeof rawThreshold === "number" && Number.isFinite(rawThreshold)
        ? rawThreshold
        : 4;
    let gate: any;
    try {
      gate = Service.get<any>("harness-llm-call-gate");
    } catch {
      gate = undefined;
    }
    if (gate && typeof gate.check === "function") {
      const stop = await gate.check({
        projectId: context?.projectId,
        provider,
        runId: context?.runId,
      });
      if (stop) {
        return {
          score: 0,
          passed: false,
          status: "error",
          reason: stop.reason,
        };
      }
    }
    const data: EvalJudgeData[] = [];
    if (context?.sent !== undefined) {
      data.push({
        label: "sent messages",
        text: typeof context.sent === "string" ? context.sent : JSON.stringify(context.sent, null, 2),
      });
    }
    if (context?.variables && Object.keys(context.variables).length) {
      data.push({
        label: "variables",
        text: JSON.stringify(context.variables, null, 2),
      });
    }
    data.push({
      label: "expected",
      text: expected ?? "",
    });
    data.push({
      label: "output",
      text: actual ?? "",
    });
    const prompt = buildJudgePrompt({ rubric, data });
    let response: any;
    const selector = Service.get<LlmSelector>("harness-llm");
    let client: any;
    try {
      if (!selector) throw new EvalError("The LLM selector is not available", 503);
      client =
        typeof selector.clientFor === "function"
          ? await selector.clientFor(provider, model, ...args)
          : selector;
      response = await client.stream(
        {
          model,
          messages: [
            {
              id: randomUUID(),
              role: "user" as const,
              content: prompt,
            },
          ],
        },
        () => undefined,
        ...args
      );
    } catch (failure: unknown) {
      return {
        score: 0,
        passed: false,
        status: "error",
        reason: redactSensitiveText(
          failure instanceof Error ? failure.message : String(failure)
        ),
      };
    } finally {
      try {
        let shared: unknown;
        try {
          shared = Service.get<any>("harness-llm")?.client;
        } catch {
          shared = undefined;
        }
        if (client && client !== shared && typeof client.shutdown === "function") {
          await client.shutdown().catch(() => undefined);
        }
      } catch {
        // a client that cannot be closed changes no score
      }
    }
    const usage = answerUsage(response);
    if (usage) {
      try {
        const cost = Service.get<any>("harness-cost");
        if (cost && typeof cost.record === "function") {
          cost.record({
            id: `judge-${randomUUID()}`,
            ...(context?.projectId ? { projectId: context.projectId } : {}),
            provider,
            model,
            usage,
          });
        }
      } catch {
        // cost collection off or refusing changes no score
      }
    }
    const parsed = parseJudgeAnswer(asString(response?.message?.content));
    if (!parsed) {
      return {
        score: 0,
        passed: false,
        status: "error",
        reason: "judge answer did not parse as JSON with a score for every criterion",
      };
    }
    const mean = weightedJudgeMean(parsed, rubric);
    if (!mean) {
      return {
        score: 0,
        passed: false,
        status: "error",
        reason: "judge answer missed a criterion or scored outside 1 to 5",
      };
    }
    const passed = mean.mean >= threshold;
    return {
      score: (mean.mean - 1) / 4,
      passed,
      status: passed ? "passed" : "failed",
      reason: mean.rationale,
    };
  }


