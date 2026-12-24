import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  postJson,
  putJson,
  request,
  serverUrl,
} from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const RAW_SECRET = "sk-abcdef123456";
const RAW_BEARER = "abc.def.ghi";
const FAILURE_MESSAGE = `provider rejected key ${RAW_SECRET} Authorization: Bearer ${RAW_BEARER}`;
const MODERATE_DANGEROUS_OUTPUT = "a".repeat(24) + "b";

interface HarnessLlmSelector {
  client: {
    enqueue(response: Record<string, unknown>): void;
    pendingResponses: number;
  };
}

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-evals-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-evals-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

interface SuiteView {
  id: string;
  datasetRevision: string;
  gatePolicy: string;
  graders: Array<Record<string, any>>;
  [key: string]: any;
}

interface RunView {
  id: string;
  suiteId: string;
  datasetRevision: string;
  status: string;
  passRate: number;
  weightedScore: number;
  gate?: string;
  deltaVsBaseline?: number;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  [key: string]: any;
}

interface ResultView {
  caseId: string;
  input: string;
  expected?: string;
  output?: string;
  passed: boolean;
  score: number;
  reason?: string;
  graderScores: Array<Record<string, any>>;
  [key: string]: any;
}

interface Harness {
  baseUrl: string;
  report: any;
}

async function createSuite(
  harness: Harness,
  body: Record<string, any>
): Promise<SuiteView> {
  const created = await postJson<SuiteView>(`${harness.baseUrl}/evals`, {
    targetKind: "prompt",
    ...body,
  });
  harness.report.assertToBe(
    201,
    created.status,
    `create eval suite "${body.title}" (${created.text})`
  );
  harness.report.assertToBeDefined(created.body?.id, "created suite id");
  return created.body;
}

async function freeze(
  harness: Harness,
  suiteId: string,
  cases: Array<Record<string, any>>,
  expectedRevision?: string
): Promise<{ revision: string; cases: ResultView[] }> {
  const frozen = await putJson<{ revision: string; cases: ResultView[] }>(
    `${harness.baseUrl}/evals/${suiteId}/cases`,
    { cases }
  );
  harness.report.assertToBe(
    200,
    frozen.status,
    `freeze dataset for ${suiteId} (${frozen.text})`
  );
  harness.report.assertToBeDefined(frozen.body?.revision, "frozen revision");
  if (expectedRevision) {
    harness.report.assertToBe(
      expectedRevision,
      frozen.body.revision,
      `frozen revision for ${suiteId}`
    );
  }
  return frozen.body;
}

async function runSuite(
  harness: Harness,
  suiteId: string,
  body: Record<string, any> = {}
): Promise<RunView> {
  const run = await postJson<RunView>(
    `${harness.baseUrl}/evals/${suiteId}/run`,
    body
  );
  harness.report.assertToBe(
    201,
    run.status,
    `run eval suite ${suiteId} (${run.text})`
  );
  harness.report.assertToBeDefined(run.body?.id, "run id");
  return run.body;
}

async function resultsOf(
  harness: Harness,
  runId: string
): Promise<ResultView[]> {
  const response = await request<ResultView[]>(
    `${harness.baseUrl}/evals/runs/${runId}/results`
  );
  harness.report.assertToBe(
    200,
    response.status,
    `GET results for ${runId}`
  );
  harness.report.assertToBe(
    true,
    Array.isArray(response.body),
    `results for ${runId} are an array`
  );
  return response.body;
}

function resultFor(results: ResultView[], output: string): ResultView {
  const match = results.find((entry) => entry.output === output);
  if (!match) {
    throw new Error(
      `No eval result with output "${output}" in ${JSON.stringify(
        results.map((entry) => entry.output)
      )}`
    );
  }
  return match;
}

describe("harness server integration: evals domain over HTTP", () => {
  const reporter = installReporter("integration-server-evals-http");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let harness: Harness;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3537-evals-http" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    harness = { baseUrl: serverUrl(server), report: undefined as any };
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - exact, contains, regex, and schema graders score pass/fail cases deterministically",
    async () => {
      const report = newReport();
      harness.report = report;

      const exact = await createSuite(harness, {
        title: "grader exact",
        graders: [{ id: "exact", kind: "exact", weight: 1 }],
      });
      await freeze(harness, exact.id, [
        { input: "echo", expected: "Alpha", output: "Alpha" },
        { input: "echo", expected: "Alpha", output: "alpha" },
      ]);
      const exactRun = await runSuite(harness, exact.id);
      const exactResults = await resultsOf(harness, exactRun.id);
      report.assertToBe(0.5, exactRun.passRate, "exact pass rate");
      report.assertToBe(0.5, exactRun.weightedScore, "exact weighted score");
      report.assertToBe(true, resultFor(exactResults, "Alpha").passed, "exact pass");
      report.assertToBe(false, resultFor(exactResults, "alpha").passed, "exact fail");
      report.assertToBe("exact", resultFor(exactResults, "Alpha").graderScores[0].kind, "exact grader kind");

      const contains = await createSuite(harness, {
        title: "grader contains",
        graders: [{ id: "contains", kind: "contains", weight: 2 }],
      });
      await freeze(harness, contains.id, [
        { input: "echo", expected: "NEEDLE", output: "prefix NEEDLE suffix" },
        { input: "echo", expected: "NEEDLE", output: "prefix suffix" },
      ]);
      const containsRun = await runSuite(harness, contains.id);
      const containsResults = await resultsOf(harness, containsRun.id);
      report.assertToBe(true, resultFor(containsResults, "prefix NEEDLE suffix").passed, "contains pass");
      report.assertToBe(false, resultFor(containsResults, "prefix suffix").passed, "contains fail");
      report.assertToBe(2, resultFor(containsResults, "prefix NEEDLE suffix").graderScores[0].weight, "contains weight");

      const regex = await createSuite(harness, {
        title: "grader regex",
        graders: [
          {
            id: "regex",
            kind: "regex",
            weight: 1,
            config: { pattern: "^\\d{3}-\\d{4}$" },
          },
        ],
      });
      await freeze(harness, regex.id, [
        { input: "echo", expected: "phone", output: "555-1234" },
        { input: "echo", expected: "phone", output: "5551234" },
      ]);
      const regexRun = await runSuite(harness, regex.id);
      const regexResults = await resultsOf(harness, regexRun.id);
      report.assertToBe(true, resultFor(regexResults, "555-1234").passed, "regex pass");
      report.assertToBe(false, resultFor(regexResults, "5551234").passed, "regex fail");
      report.assertToContain(
        String(resultFor(regexResults, "5551234").reason),
        "did not match",
        "regex fail reason"
      );

      const schema = await createSuite(harness, {
        title: "grader schema",
        graders: [
          {
            id: "schema",
            kind: "schema",
            weight: 1,
            config: { requiredKeys: ["id", "name"] },
          },
        ],
      });
      await freeze(harness, schema.id, [
        { input: "echo", expected: "json", output: '{"id":"1","name":"x"}' },
        { input: "echo", expected: "json", output: '{"id":"1"}' },
        { input: "echo", expected: "json", output: "not json" },
      ]);
      const schemaRun = await runSuite(harness, schema.id);
      const schemaResults = await resultsOf(harness, schemaRun.id);
      report.assertToBe(true, resultFor(schemaResults, '{"id":"1","name":"x"}').passed, "schema pass");
      report.assertToBe(false, resultFor(schemaResults, '{"id":"1"}').passed, "schema missing key fail");
      report.assertToContain(
        String(resultFor(schemaResults, '{"id":"1"}').reason),
        "name",
        "schema missing key reason"
      );
      report.assertToBe(false, resultFor(schemaResults, "not json").passed, "schema invalid json fail");
      report.assertToBe(1 / 3, schemaRun.passRate, "schema pass rate");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          exact: exactRun,
          contains: containsRun,
          regex: regexRun,
          schema: schemaRun,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - suite/dataset/run/results lifecycle bumps the dataset revision and persists deterministic recorded runs",
    async () => {
      const report = newReport();
      harness.report = report;

      const suite = await createSuite(harness, {
        title: "recorded deterministic",
        graders: [{ id: "exact", kind: "exact", weight: 1 }],
      });
      report.assertToBe("v1", suite.datasetRevision, "new suite starts at v1");

      const frozen = await freeze(harness, suite.id, [
        { input: "two plus two", expected: "4", output: "4" },
        { input: "three plus three", expected: "6", output: "7" },
      ]);
      report.assertToBe("v2", frozen.revision, "freeze bumps the dataset revision");

      const suiteAfter = await request<SuiteView>(
        `${harness.baseUrl}/evals/${suite.id}`
      );
      report.assertToBe(200, suiteAfter.status, "GET suite status");
      report.assertToBe("v2", suiteAfter.body.datasetRevision, "suite pins frozen revision");

      const cases = await request<ResultView[]>(
        `${harness.baseUrl}/evals/${suite.id}/cases`
      );
      report.assertToBe(200, cases.status, "GET frozen cases status");
      report.assertToBe(2, cases.body.length, "frozen case count");
      report.assertToBe(
        true,
        cases.body.every((entry) => entry.datasetRevision === "v2"),
        "frozen cases carry the pinned revision"
      );

      const first = await runSuite(harness, suite.id);
      report.assertToBe("v2", first.datasetRevision, "run records dataset revision");
      report.assertToBe(0.5, first.passRate, "run pass rate");
      report.assertToBe(0.5, first.weightedScore, "run weighted score");
      report.assertToBe(2, first.totalCases, "run total cases");
      report.assertToBe(1, first.passedCases, "run passed cases");
      report.assertToBe(1, first.failedCases, "run failed cases");
      report.assertToBe("passed", first.status, "run status at the 0.5 threshold");

      const firstResults = await resultsOf(harness, first.id);
      report.assertToBe(2, firstResults.length, "first run result count");
      report.assertToBe("4", resultFor(firstResults, "4").output, "recorded output is preserved");

      const second = await runSuite(harness, suite.id);
      const secondResults = await resultsOf(harness, second.id);
      report.assertToBe(first.passRate, second.passRate, "re-run pass rate is deterministic");
      report.assertToBe(
        first.weightedScore,
        second.weightedScore,
        "re-run weighted score is deterministic"
      );
      for (const output of ["4", "7"]) {
        const left = resultFor(firstResults, output);
        const right = resultFor(secondResults, output);
        report.assertToBe(left.passed, right.passed, `re-run pass for ${output}`);
        report.assertToBe(left.score, right.score, `re-run score for ${output}`);
        report.assertToBe(left.output, right.output, `re-run recorded output for ${output}`);
      }

      const runs = await request<RunView[]>(
        `${harness.baseUrl}/evals/${suite.id}/runs`
      );
      report.assertToBe(200, runs.status, "GET suite runs status");
      const runIds = runs.body.map((entry) => entry.id);
      report.assertToContain(runIds, first.id, "first run is listed");
      report.assertToContain(runIds, second.id, "second run is listed");

      await submitReport(reporter, report, {
        status: 200,
        data: { first, second, results: firstResults },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - block and warn gates compare against a baseline pass rate",
    async () => {
      const report = newReport();
      harness.report = report;

      const gate = async (policy: "block" | "warn") => {
        const suite = await createSuite(harness, {
          title: `gate ${policy}`,
          gatePolicy: policy,
          graders: [{ id: "exact", kind: "exact", weight: 1 }],
        });
        await freeze(harness, suite.id, [
          { input: "a", expected: "A", output: "A" },
          { input: "b", expected: "B", output: "B" },
        ]);
        const baseline = await runSuite(harness, suite.id);
        report.assertToBe(1, baseline.passRate, `${policy} baseline pass rate`);
        report.assertToBe("pass", baseline.gate, `${policy} baseline gate`);

        await freeze(harness, suite.id, [
          { input: "a", expected: "A", output: "X" },
          { input: "b", expected: "B", output: "Y" },
        ]);
        const regressed = await runSuite(harness, suite.id, {
          baselineRunId: baseline.id,
        });
        report.assertToBe(0, regressed.passRate, `${policy} regressed pass rate`);
        report.assertToBe(-1, regressed.deltaVsBaseline, `${policy} delta vs baseline`);
        report.assertToBe(
          policy === "block" ? "fail" : "warn",
          regressed.gate,
          `${policy} gate outcome`
        );
        return regressed;
      };

      const blocked = await gate("block");
      const warned = await gate("warn");

      await submitReport(reporter, report, {
        status: 200,
        data: { blocked, warned },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - prompt variant comparison scores the same frozen outputs without provider calls",
    async () => {
      const report = newReport();
      harness.report = report;

      const response = await postJson<Array<Record<string, any>>>(
        `${harness.baseUrl}/evals/prompt/compare`,
        {
          cases: [
            { input: "a", expected: "A", output: "A" },
            { input: "b", expected: "B", output: "B" },
          ],
          variants: [
            { id: "v1", label: "one", prompt: "Prompt one" },
            { id: "v2", label: "two", prompt: "Prompt two" },
          ],
        }
      );
      report.assertToBe(201, response.status, "prompt compare status");
      report.assertToBe(2, response.body.length, "one result per variant");
      report.assertToEqual(
        ["v1", "v2"],
        response.body.map((entry) => entry.variantId).sort(),
        "variant ids"
      );
      for (const entry of response.body) {
        report.assertToBe(1, entry.pass, `${entry.variantId} pass rate`);
        report.assertToBe(1, entry.score, `${entry.variantId} score`);
        report.assertToEqual([], entry.regressions, `${entry.variantId} regressions`);
      }
      report.assertToBe(
        0,
        response.body.find((entry) => entry.variantId === "v1")?.deltaVsBaseline,
        "baseline variant delta"
      );

      const suite = await createSuite(harness, {
        title: "suite prompt compare",
        graders: [{ id: "exact", kind: "exact", weight: 1 }],
      });
      await freeze(harness, suite.id, [
        { input: "a", expected: "A", output: "A" },
      ]);
      const suiteCompare = await postJson<Array<Record<string, any>>>(
        `${harness.baseUrl}/evals/prompt/compare`,
        {
          suiteId: suite.id,
          variants: [{ id: "only", label: "only", prompt: "Prompt" }],
        }
      );
      report.assertToBe(201, suiteCompare.status, "suite prompt compare status");
      report.assertToBe(1, suiteCompare.body.length, "suite prompt compare result count");
      report.assertToBe(1, suiteCompare.body[0].pass, "suite prompt compare pass");

      await submitReport(reporter, report, {
        status: 200,
        data: { compare: response.body, suiteCompare: suiteCompare.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - invalid suite input is rejected instead of creating a broken suite",
    async () => {
      const report = newReport();
      harness.report = report;
      const invalid = await postJson(`${harness.baseUrl}/evals`, {
        targetKind: "prompt",
      });
      report.assertToBe(422, invalid.status, "missing title is a 422 validation error");
      await submitReport(reporter, report, {
        status: invalid.status,
        data: invalid.body,
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - unsafe regex wrappers are rejected without catastrophic backtracking, and a safe regex still grades",
    async () => {
      const report = newReport();
      harness.report = report;

      // `(a+)+$` keeps the original 5000-char probe. The paren-wrapped variants
      // use a moderate probe so the PRE-FIX guard, which only catches the flat
      // shape, fails the "unsafe" reason assertion quickly instead of hanging
      // on catastrophic backtracking.
      const unsafeCases: Array<{
        pattern: string;
        output: string;
        label: string;
      }> = [
        { pattern: "(a+)+$", output: "a".repeat(5000) + "b", label: "flat nested quantifier" },
        { pattern: "^((a+))+$", output: MODERATE_DANGEROUS_OUTPUT, label: "doubly-wrapped quantifier" },
        { pattern: "^((a|a))+$", output: MODERATE_DANGEROUS_OUTPUT, label: "wrapped alternation" },
        { pattern: "^(((a+)))+$", output: MODERATE_DANGEROUS_OUTPUT, label: "triply-wrapped quantifier" },
        { pattern: "^(a{1,100})+$", output: MODERATE_DANGEROUS_OUTPUT, label: "wrapped bounded quantifier" },
      ];

      const unsafeOutcomes: Array<Record<string, any>> = [];
      for (const entry of unsafeCases) {
        const suite = await createSuite(harness, {
          title: `regex ReDoS guard ${entry.label}`,
          graders: [
            {
              id: "regex",
              kind: "regex",
              weight: 1,
              config: { pattern: entry.pattern },
            },
          ],
        });
        const startedAt = Date.now();
        const run = await postJson<RunView>(
          `${harness.baseUrl}/evals/${suite.id}/run`,
          {
            cases: [
              {
                input: "echo",
                expected: "should not hang",
                output: entry.output,
              },
            ],
          }
        );
        const elapsedMs = Date.now() - startedAt;

        report.assertToBe(
          201,
          run.status,
          `unsafe regex /${entry.pattern}/ run completes (${run.text})`
        );
        report.assertToBe(
          true,
          elapsedMs < 5000,
          `unsafe regex /${entry.pattern}/ returned in ${elapsedMs}ms (must be < 5000ms)`
        );
        report.assertToBeDefined(run.body?.id, `unsafe regex run id for /${entry.pattern}/`);

        const unsafeResults = await resultsOf(harness, run.body.id);
        report.assertToBe(
          1,
          unsafeResults.length,
          `unsafe regex result count for /${entry.pattern}/`
        );
        report.assertToBe(
          false,
          unsafeResults[0].passed,
          `unsafe regex case fails for /${entry.pattern}/`
        );
        report.assertToContain(
          String(unsafeResults[0].reason).toLowerCase(),
          "unsafe",
          `unsafe regex failure reason for /${entry.pattern}/ mentions unsafe`
        );
        unsafeOutcomes.push({
          pattern: entry.pattern,
          elapsedMs,
          reason: unsafeResults[0].reason,
        });
      }

      const safe = await createSuite(harness, {
        title: "regex safe control",
        graders: [
          { id: "regex", kind: "regex", weight: 1, config: { pattern: "^ok$" } },
        ],
      });
      const safeRun = await runSuite(harness, safe.id, {
        cases: [{ input: "echo", expected: "ok", output: "ok" }],
      });
      const safeResults = await resultsOf(harness, safeRun.id);
      report.assertToBe(true, safeResults[0].passed, "safe regex control passes");
      report.assertToBe(1, safeRun.passRate, "safe regex control pass rate");

      await submitReport(reporter, report, {
        status: 201,
        data: { unsafeOutcomes, safeRun, safeResults },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - eval fan-out caps reject over-cap requests with 400 before provider work",
    async () => {
      const report = newReport();
      harness.report = report;

      const suite = await createSuite(harness, {
        title: "fan-out caps",
        graders: [{ id: "exact", kind: "exact", weight: 1 }],
      });
      const beforeRuns = await request<RunView[]>(
        `${harness.baseUrl}/evals/${suite.id}/runs`
      );
      report.assertToBe(200, beforeRuns.status, "GET baseline runs status");

      const tooManyCases = await postJson(
        `${harness.baseUrl}/evals/${suite.id}/run`,
        {
          cases: Array.from({ length: 501 }, (_, index) => ({
            input: `case ${index}`,
            expected: "x",
            output: "x",
          })),
        }
      );
      report.assertToBe(
        400,
        tooManyCases.status,
        `501 inline cases rejected with 400 (${tooManyCases.text})`
      );

      const afterRuns = await request<RunView[]>(
        `${harness.baseUrl}/evals/${suite.id}/runs`
      );
      report.assertToBe(200, afterRuns.status, "GET runs after rejection status");
      report.assertToBe(
        beforeRuns.body.length,
        afterRuns.body.length,
        "no run row created for an over-cap 501-case request"
      );

      const manyVariants = await postJson(
        `${harness.baseUrl}/evals/prompt/compare`,
        {
          cases: [{ input: "a", expected: "A", output: "A" }],
          variants: Array.from({ length: 21 }, (_, index) => ({
            id: `v${index}`,
            label: `variant ${index}`,
            prompt: "prompt",
          })),
        }
      );
      report.assertToBe(
        400,
        manyVariants.status,
        `21 variants rejected with 400 (${manyVariants.text})`
      );

      const tooManyModels = await postJson(
        `${harness.baseUrl}/evals/prompt/compare`,
        {
          cases: [{ input: "a", expected: "A", output: "A" }],
          variants: [{ id: "v1", label: "one", prompt: "prompt" }],
          modelIds: Array.from({ length: 6 }, (_, index) => `model-${index}`),
        }
      );
      report.assertToBe(
        400,
        tooManyModels.status,
        `6 request modelIds rejected with 400 (${tooManyModels.text})`
      );

      const tooManyVariantModels = await postJson(
        `${harness.baseUrl}/evals/prompt/compare`,
        {
          cases: [{ input: "a", expected: "A", output: "A" }],
          variants: [
            {
              id: "v1",
              label: "one",
              prompt: "prompt",
              modelIds: Array.from(
                { length: 6 },
                (_, index) => `variant-model-${index}`
              ),
            },
          ],
        }
      );
      report.assertToBe(
        400,
        tooManyVariantModels.status,
        `6 per-variant modelIds rejected with 400 (${tooManyVariantModels.text})`
      );

      await submitReport(reporter, report, {
        status: tooManyCases.status,
        data: {
          tooManyCases: tooManyCases.body,
          manyVariants: manyVariants.body,
          tooManyModels: tooManyModels.body,
          tooManyVariantModels: tooManyVariantModels.body,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 8 - freezeDataset caps case count and per-field length without destroying the existing dataset",
    async () => {
      const report = newReport();
      harness.report = report;

      const suite = await createSuite(harness, {
        title: "freeze dataset caps",
        graders: [{ id: "exact", kind: "exact", weight: 1 }],
      });
      await freeze(harness, suite.id, [
        { input: "keep me", expected: "kept", output: "kept" },
      ]);

      const before = await request<ResultView[]>(
        `${harness.baseUrl}/evals/${suite.id}/cases`
      );
      report.assertToBe(200, before.status, "GET cases before over-cap freeze status");
      report.assertToBe(1, before.body.length, "one case before over-cap freeze");

      const tooManyCases = await putJson(
        `${harness.baseUrl}/evals/${suite.id}/cases`,
        {
          cases: Array.from({ length: 501 }, (_, index) => ({
            input: `case ${index}`,
            expected: "x",
            output: "x",
          })),
        }
      );
      report.assertToBe(
        400,
        tooManyCases.status,
        `501 frozen cases rejected with 400 (${tooManyCases.text})`
      );

      const after = await request<ResultView[]>(
        `${harness.baseUrl}/evals/${suite.id}/cases`
      );
      report.assertToBe(200, after.status, "GET cases after over-cap freeze status");
      report.assertToBe(
        1,
        after.body.length,
        "rejected 501-case freeze preserves the existing single case"
      );
      report.assertToBe(
        "keep me",
        after.body[0]?.input,
        "existing case input is preserved after the rejected freeze"
      );

      const overLongField = await putJson(
        `${harness.baseUrl}/evals/${suite.id}/cases`,
        {
          cases: [
            {
              input: "a".repeat(20001),
              expected: "x",
              output: "x",
            },
          ],
        }
      );
      report.assertToBe(
        true,
        overLongField.status === 422 || overLongField.status === 400,
        `over-long case field rejected with 422/400 (got ${overLongField.status}: ${overLongField.text})`
      );

      const afterField = await request<ResultView[]>(
        `${harness.baseUrl}/evals/${suite.id}/cases`
      );
      report.assertToBe(
        1,
        afterField.body.length,
        "over-long field freeze preserves the existing dataset"
      );

      await submitReport(reporter, report, {
        status: tooManyCases.status,
        data: {
          tooManyCases: tooManyCases.body,
          overLongField: overLongField.body,
          preserved: after.body,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 9 - prompt compare caps combined invocation fan-out and redacts provider failures before they reach the response",
    async () => {
      const report = newReport();
      harness.report = report;

      const selector = await libService<HarnessLlmSelector>("harness-llm");
      const client = selector.client;
      const pendingBefore = client.pendingResponses;
      // One queued failure serves both assertions: the over-cap compare must
      // not consume it, then the redaction compare consumes exactly that one.
      client.enqueue({ error: FAILURE_MESSAGE });
      const pendingQueued = client.pendingResponses;

      const overCap = await postJson(
        `${harness.baseUrl}/evals/prompt/compare`,
        {
          modelIds: Array.from({ length: 5 }, (_, index) => `model-${index}`),
          variants: Array.from({ length: 20 }, (_, index) => ({
            id: `v${index}`,
            label: `variant ${index}`,
            prompt: "Answer",
          })),
          cases: Array.from({ length: 21 }, (_, index) => ({
            input: `question ${index}`,
            expected: "answer",
          })),
        }
      );
      report.assertToBe(
        400,
        overCap.status,
        `2100 planned provider calls rejected with 400 (${overCap.text})`
      );
      report.assertToBe(
        pendingQueued,
        client.pendingResponses,
        "over-cap compare returns before consuming any provider response"
      );

      // The harness error envelope only exposes `exception.message` outside
      // production, so flip the ESM logging environment the booted filter reads
      // to "test" for this assertion and restore it afterwards.
      const logging = await import(
        "../../../node_modules/@decaf-ts/logging/lib/esm/index.js"
      );
      const previousEnv = logging.LoggedEnvironment.env;
      let secretCompare: Awaited<ReturnType<typeof postJson>>;
      logging.LoggedEnvironment.env = "test";
      try {
        secretCompare = await postJson(
          `${harness.baseUrl}/evals/prompt/compare`,
          {
            cases: [{ input: "hi", expected: "secret" }],
            variants: [{ id: "v1", label: "one", prompt: "Answer" }],
          }
        );
      } finally {
        logging.LoggedEnvironment.env = previousEnv;
      }
      report.assertToBe(
        true,
        secretCompare.status >= 400 && secretCompare.status < 600,
        `provider failure surfaces as an error status (got ${secretCompare.status})`
      );
      report.assertToBe(
        false,
        secretCompare.text.includes(RAW_SECRET),
        "compare response body does not leak the api key"
      );
      report.assertToBe(
        false,
        secretCompare.text.includes(RAW_BEARER),
        "compare response body does not leak the bearer token"
      );
      report.assertToContain(
        secretCompare.text,
        "[redacted]",
        "compare response body carries the redaction marker"
      );
      report.assertToBe(
        pendingBefore,
        client.pendingResponses,
        "redaction compare consumes the queued provider failure so later steps are unaffected"
      );

      await submitReport(reporter, report, {
        status: secretCompare.status,
        data: {
          overCap: overCap.body,
          secretCompare: secretCompare.body,
        },
      });
    }
  );
});
