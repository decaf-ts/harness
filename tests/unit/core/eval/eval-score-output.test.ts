/**
 * @module harness/tests/unit/core/eval/eval-score-output.test
 * @summary Public scoring seam of the core eval service (`scoreOutput`), reached by
 * `Service.get("harness-evals")`, the regex bounded worker and the judge scoring rule.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/eval/EvalService";
import type { EvalService } from "../../../../src/backend/core/eval/EvalService";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const LLM_KEY = Symbol.for("harness-llm");

interface RegistryCache {
  cache: Record<symbol, { instance?: unknown }>;
}

function registryCache(): RegistryCache["cache"] {
  return (Injectables.getRegistry() as unknown as RegistryCache).cache;
}

describe("EvalService scoreOutput seam", () => {
  let adapter: RamAdapter;
  let alias: string;
  let service: EvalService;

  beforeEach(async () => {
    alias = `eval-score-output-${randomUUID()}`;
    adapter = new RamAdapter({ user: "harness" }, alias);
    await adapter.initialize();
    Adapter.setCurrent(alias);
    delete registryCache()[LLM_KEY];
    service = Service.get<EvalService>("harness-evals");
  });

  afterEach(async () => {
    delete registryCache()[LLM_KEY];
    await adapter.shutdown();
    Adapter.unregister(alias);
  });

  it("[C49] is public, reached by Service.get, and scores exact, contains, regex and schema as 1 passed or 0 failed", async () => {
    expect(typeof service.scoreOutput).toBe("function");
    const exactPass = await service.scoreOutput(
      { id: "g", kind: "exact", config: {} },
      "4",
      "4"
    );
    expect(exactPass).toMatchObject({ score: 1, passed: true, status: "passed" });
    const exactFail = await service.scoreOutput(
      { id: "g", kind: "exact", config: {} },
      "5",
      "4"
    );
    expect(exactFail).toMatchObject({ score: 0, passed: false, status: "failed" });
    const contains = await service.scoreOutput(
      { id: "g", kind: "contains", config: {} },
      "hello world",
      "world"
    );
    expect(contains).toMatchObject({ score: 1, passed: true, status: "passed" });
    const regex = await service.scoreOutput(
      { id: "g", kind: "regex", config: { pattern: "^a+$" } },
      "aaa",
      ""
    );
    expect(regex).toMatchObject({ score: 1, passed: true, status: "passed" });
    const regexFail = await service.scoreOutput(
      { id: "g", kind: "regex", config: { pattern: "^a+$" } },
      "bbb",
      ""
    );
    expect(regexFail).toMatchObject({ score: 0, passed: false, status: "failed" });
    const executorFailure = await service.scoreOutput(
      { id: "g", kind: "regex", config: { pattern: "(" } },
      "aaa",
      ""
    );
    expect(executorFailure.status).toBe("error");
    expect(executorFailure.passed).toBe(false);
    expect(executorFailure.score).toBe(0);
  });

  it("[C26] a regex check uses the core bounded worker and a time out answers status error", async () => {
    const result = await service.scoreOutput(
      { id: "g", kind: "regex", config: { pattern: "^a*a*a*b$" } },
      `${"a".repeat(4096)}!`,
      ""
    );
    expect(result.status).toBe("error");
    expect(result.reason).toMatch(/timed out/);
  });

  it("[C27] a schema check passes only when the output parses as a JSON object holding every required key", async () => {
    const grader = {
      id: "g",
      kind: "schema" as const,
      config: { requiredKeys: ["name", "age"] },
    };
    expect(
      await service.scoreOutput(grader, '{"name":"Ada","age":36}', "")
    ).toMatchObject({ score: 1, passed: true, status: "passed" });
    const missing = await service.scoreOutput(grader, '{"name":"Ada"}', "");
    expect(missing).toMatchObject({ score: 0, passed: false, status: "failed" });
    expect(missing.reason).toContain("age");
    expect(
      (await service.scoreOutput(grader, '["name","age"]', "")).status
    ).toBe("failed");
    expect(
      (await service.scoreOutput(grader, "not json", "")).status
    ).toBe("failed");
  });

  it("[C50] grade keeps the weighted average over score, counts an error grader as not passed with error: before the reason and scores the judge as (mean - 1) / 4", async () => {
    const answer = JSON.stringify({
      scores: [
        { criterion: "accuracy", score: 4, weight: 1 },
        { criterion: "clarity", score: 2, weight: 3 },
      ],
      overall: 3,
      rationale: "clear but inaccurate",
    });
    const stream = async () => ({
      message: { content: answer },
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    Injectables.register(
      { stream, clientFor: async () => ({ stream }) },
      LLM_KEY,
      { singleton: true },
      true
    );
    const rubric = [
      { criterion: "accuracy", weight: 1 },
      { criterion: "clarity", weight: 3 },
    ];
    const passed = await service.createSuite({
      title: "judge pass",
      targetKind: "prompt",
      graders: [
        {
          id: "judge",
          kind: "llm-judge",
          weight: 1,
          config: {
            provider: "mock",
            model: "mock-model",
            rubric,
            threshold: 2.5,
          },
        },
      ],
    });
    const runPass = await service.run(passed.id, {
      cases: [{ input: "question", expected: "expected", output: "actual" }],
    });
    expect(runPass.passedCases).toBe(1);
    const results = await service.listResults(runPass.id);
    expect(results[0].score).toBeCloseTo(0.375, 6);
    expect(results[0].graderScores[0].reason).toContain("clear but inaccurate");
    const failed = await service.createSuite({
      title: "judge fail",
      targetKind: "prompt",
      graders: [
        {
          id: "judge",
          kind: "llm-judge",
          weight: 1,
          config: {
            provider: "mock",
            model: "mock-model",
            rubric,
            threshold: 2.6,
          },
        },
      ],
    });
    const runFail = await service.run(failed.id, {
      cases: [{ input: "question", expected: "expected", output: "actual" }],
    });
    const failedResults = await service.listResults(runFail.id);
    expect(failedResults[0].passed).toBe(false);
    expect(failedResults[0].score).toBeCloseTo(0.375, 6);

    const mixed = await service.createSuite({
      title: "error grader",
      targetKind: "prompt",
      graders: [
        { id: "exact", kind: "exact", weight: 1 },
        { id: "broken", kind: "regex", weight: 1, config: { pattern: "(" } },
      ],
    });
    const runMixed = await service.run(mixed.id, {
      cases: [{ input: "question", expected: "same", output: "same" }],
    });
    const mixedResults = await service.listResults(runMixed.id);
    expect(mixedResults[0].passed).toBe(false);
    expect(mixedResults[0].score).toBeCloseTo(0.5, 6);
    const failedGrader = mixedResults[0].graderScores.find(
      (entry: any) => entry.graderId === "broken"
    );
    expect(failedGrader.passed).toBe(false);
    expect(failedGrader.score).toBe(0);
    expect(failedGrader.reason?.startsWith("error:")).toBe(true);
  });
});
