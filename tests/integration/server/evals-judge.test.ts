import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resetHarnessProcessState, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { removeDir } from "../../unit/core/tools/support";
import {
  api,
  prepareEnv,
  PROVIDERS_PLUGIN,
  startFakeLlm,
  type FakeLlm,
} from "../plugins/prompt-studio/prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-evals-judge-");
const RUBRIC = [
  { criterion: "accuracy", weight: 1 },
  { criterion: "clarity", weight: 3 },
];

describe("Eval service LLM judge grader", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let fake: FakeLlm;

  const createSuite = async (body: Record<string, unknown>): Promise<any> => {
    const response = await api(baseUrl, "POST", "/evals", {
      targetKind: "prompt",
      ...body,
    });
    expect(response.status, response.text).toBe(201);
    return response.body;
  };

  const runSuite = async (suiteId: string, body: Record<string, unknown> = {}): Promise<any> => {
    const response = await api(baseUrl, "POST", `/evals/${suiteId}/run`, body);
    expect(response.status, response.text).toBe(201);
    return response.body;
  };

  const resultsOf = async (runId: string): Promise<any[]> => {
    const response = await api(baseUrl, "GET", `/evals/runs/${runId}/results`);
    expect(response.status, response.text).toBe(200);
    return response.body;
  };

  const judgeAnswer = (accuracy: number, clarity: number): string =>
    JSON.stringify({
      scores: [
        { criterion: "accuracy", score: accuracy, weight: 1 },
        { criterion: "clarity", score: clarity, weight: 3 },
      ],
      overall: 3,
      rationale: "judged",
    });

  beforeAll(async () => {
    resetHarnessProcessState();
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: `evals-judge-${randomUUID()}` } as any,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [PROVIDERS_PLUGIN],
    });
    baseUrl = serverUrl(server);
    fake = await startFakeLlm();
    const provider = await api(baseUrl, "POST", "/providers", {
      id: "local",
      label: "local",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "alpha" }],
      apiKey: "evals-judge-key",
    });
    expect(provider.status, provider.text).toBe(201);
  });

  afterAll(async () => {
    await fake?.close();
    await server?.close();
    resetHarnessProcessState();
    await removeDir(env.root);
  });

  it("[C45] a suite using llm-judge scores through scoreOutput with the configured provider, model, rubric and threshold", async () => {
    fake.replies.length = 0;
    await createSuite({
      title: "judge pass",
      graders: [
        {
          id: "judge",
          kind: "llm-judge",
          weight: 1,
          config: { provider: "local", model: "alpha", rubric: RUBRIC, threshold: 2.5 },
        },
      ],
    });
    const suites = await api(baseUrl, "GET", "/evals");
    const suite = suites.body.find((row: any) => row.title === "judge pass");
    expect(suite).toBeDefined();
    fake.replies.push({ text: judgeAnswer(4, 2) });
    const before = fake.requests.length;
    const run = await runSuite(suite.id, {
      cases: [{ input: "question", expected: "expected", output: "actual" }],
    });
    expect(run.status).toBe("passed");
    expect(run.passedCases).toBe(1);
    expect(fake.requests.length).toBe(before + 1);
    expect(fake.requests[before].body.model).toBe("alpha");
    const results = await resultsOf(run.id);
    expect(results[0].passed).toBe(true);
    expect(results[0].score).toBeCloseTo(0.375, 6);

    const failSuite = await createSuite({
      title: "judge fail",
      graders: [
        {
          id: "judge",
          kind: "llm-judge",
          weight: 1,
          config: { provider: "local", model: "alpha", rubric: RUBRIC, threshold: 2.6 },
        },
      ],
    });
    fake.replies.push({ text: judgeAnswer(4, 2) });
    const failedRun = await runSuite(failSuite.id, {
      cases: [{ input: "question", expected: "expected", output: "actual" }],
    });
    expect(failedRun.status).toBe("failed");
    const failedResults = await resultsOf(failedRun.id);
    expect(failedResults[0].passed).toBe(false);
    expect(failedResults[0].score).toBeCloseTo(0.375, 6);
  });

  it("[C46] a suite already stored with a custom grader keeps it and its case is not passed with a reason naming custom", async () => {
    const suite = await createSuite({
      title: "stored custom",
      graders: [{ id: "exact", kind: "exact", weight: 1 }],
    });
    const evals = await libService<any>("harness-evals");
    const row = await evals.suitesRepo().read(suite.id);
    row.graders = [{ id: "custom", kind: "custom", weight: 1, config: {} }];
    await evals.suitesRepo().update(row);
    const read = await api(baseUrl, "GET", `/evals/${suite.id}`);
    expect(read.status, read.text).toBe(200);
    expect(read.body.graders[0].kind).toBe("custom");
    const run = await runSuite(suite.id, {
      cases: [{ input: "question", expected: "expected", output: "actual" }],
    });
    const results = await resultsOf(run.id);
    expect(results[0].passed).toBe(false);
    expect(results[0].reason).toContain("custom");
    expect(run.passedCases).toBe(0);
  });

  it("[C47] an eval run naming a provider and model calls that provider's address with that model and never the default provider", async () => {
    const llm = await libService<any>("harness-llm");
    const defaultStream = vi.spyOn(Object.getPrototypeOf(llm), "stream");
    try {
      const suite = await createSuite({
        title: "requested provider",
        prompt: "Answer the question",
        graders: [{ id: "contains", kind: "contains", weight: 1 }],
      });
      fake.replies.length = 0;
      fake.replies.push({ text: "the right answer" });
      const before = fake.requests.length;
      const run = await runSuite(suite.id, {
        provider: "local",
        model: "alpha",
        cases: [{ input: "question", expected: "right" }],
      });
      expect(run.provider).toBe("local");
      expect(run.model).toBe("alpha");
      expect(fake.requests.length).toBe(before + 1);
      expect(fake.requests[before].url).toContain("/chat/completions");
      expect(fake.requests[before].body.model).toBe("alpha");
      expect(defaultStream).not.toHaveBeenCalled();
      const results = await resultsOf(run.id);
      expect(results[0].output).toBe("the right answer");
      expect(results[0].passed).toBe(true);
    } finally {
      defaultStream.mockRestore();
    }
  });

  it("[C48] creating an eval suite with a custom grader is refused with 400 and stores no suite", async () => {
    const title = `custom refused ${randomUUID()}`;
    const response = await api(baseUrl, "POST", "/evals", {
      targetKind: "prompt",
      title,
      graders: [{ id: "custom", kind: "custom", weight: 1, config: {} }],
    });
    expect(response.status, response.text).toBe(400);
    const suites = await api(baseUrl, "GET", "/evals");
    expect(suites.body.some((row: any) => row.title === title)).toBe(false);
  });
});
