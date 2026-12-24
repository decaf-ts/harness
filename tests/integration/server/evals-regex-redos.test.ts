import "reflect-metadata";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
} from "../../unit/core/tools/support";
import { describe, expect, it, vi } from "vitest";

/**
 * F7 regression: the eval regex grader runs a client-supplied pattern against a
 * capped 4096-char actual. Sequential overlapping quantifiers such as
 * `^a*a*a*a*$` are not nested-group wrappers, so the F1 depth/ambiguity guard
 * accepts them; the synchronous `RegExp.test` then backtracks for minutes and
 * pins the whole Node event loop.
 *
 * The eval server is booted in a child process (the same built `lib/esm` entry
 * the existing HTTP eval suite uses) so this test can observe a pinned event
 * loop without hanging the test worker: the parent measures wall time, probes a
 * concurrent `/evals` request, then kills the pinned child. After remediation
 * the same assertions prove the run is bounded (<100 ms) and the loop stays
 * responsive.
 */

const ROOT = resolve(__dirname, "../../..");
// The built tree is the production entry; the env override lets the same test
// run against a patched build while validating the regression harness itself.
const BUILT_BOOTSTRAP = process.env.SAA3603_BOOTSTRAP_PATH
  ? resolve(process.env.SAA3603_BOOTSTRAP_PATH)
  : resolve(ROOT, "lib/esm/backend/server/bootstrap.js");
// Booting the built tree is how production and the sibling eval HTTP suite run;
// report an unbuilt checkout as a build-gated skip instead of a false failure.
const HAS_BUILT_LIB = existsSync(BUILT_BOOTSTRAP);

/** Mirror of the service cap: the regex grader only tests this many chars. */
const MAX_REGEX_ACTUAL = 4096;
/** Required upper bound for one eval run once execution is bounded. */
const BOUNDED_MS = 100;
/** Required upper bound for a concurrent probe while the run is in flight. */
const PROBE_BOUND_MS = 250;
/** Parent-side deadline that turns an unbounded run into observable failure. */
const RUN_DEADLINE_MS = 2500;
/** Parent-side deadline for the concurrent event-loop probe. */
const PROBE_DEADLINE_MS = 500;
/** Boot budget for the child harness server. */
const BOOT_TIMEOUT_MS = 90000;
/** Delay before the probe so the run request reaches the pinned loop first. */
const PROBE_DELAY_MS = 75;

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

/** 4096-char non-matching actual: the full capped `MAX_REGEX_ACTUAL` window. */
const NON_MATCHING_ACTUAL = "a".repeat(MAX_REGEX_ACTUAL - 1) + "!";

const CHILD_BOOTSTRAP = `
import { pathToFileURL } from "node:url";
try {
  const mod = await import(pathToFileURL(process.env.SAA3603_BOOTSTRAP_PATH).href);
  const server = await mod.bootstrapHarnessServer({
    persistence: { adapter: "ram", alias: "saa-3603-" + process.pid },
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots: [],
    enabledPlugins: [],
  });
  await server.listen();
  const address = server.app.getHttpServer().address();
  process.stdout.write("SAA3603_LISTENING http://127.0.0.1:" + address.port + "\\n");
  process.on("SIGTERM", () => {
    Promise.race([server.close(), new Promise((done) => setTimeout(done, 200))])
      .catch(() => undefined)
      .finally(() => process.exit(0));
  });
  setInterval(() => undefined, 1 << 30);
} catch (error) {
  const detail = error && error.stack ? error.stack : String(error);
  process.stderr.write("SAA3603_BOOT_FAILED " + detail + "\\n");
  process.exit(1);
}
`;

interface ChildServer {
  url: string;
  child: ChildProcess;
  logs: () => string;
  dispose: () => Promise<void>;
}

interface HttpOutcome {
  status?: number;
  body?: any;
  text?: string;
  elapsedMs: number;
  aborted: boolean;
  error?: string;
}

interface RunProbeOutcome {
  run: HttpOutcome;
  probe: HttpOutcome;
  result?: Record<string, any>;
}

function childEnv(harnessHome: string, workspaceRoot: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HARNESS__LLM__PROVIDER: "mock",
    HARNESS__GUARD: "auto",
    HARNESS__HOME: harnessHome,
    HARNESS__TOOLS__WORKSPACE_ROOT: workspaceRoot,
    SAA3603_BOOTSTRAP_PATH: BUILT_BOOTSTRAP,
  };
  for (const key of Object.keys(env)) {
    if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete env[key];
  }
  return env;
}

function waitForExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve(true);
  }
  return new Promise<boolean>((resolveExit) => {
    const timer = setTimeout(() => resolveExit(false), timeoutMs);
    child.once("close", () => {
      clearTimeout(timer);
      resolveExit(true);
    });
  });
}

async function startServer(): Promise<ChildServer> {
  const harnessHome = mkdtempSync(join(tmpdir(), "saa3603-evals-home-"));
  const workspaceRoot = mkdtempSync(join(tmpdir(), "saa3603-evals-ws-"));
  const child = spawn(
    process.execPath,
    ["--input-type=module", "-e", CHILD_BOOTSTRAP],
    {
      cwd: ROOT,
      env: childEnv(harnessHome, workspaceRoot),
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let stdout = "";
  let stderr = "";
  child.stdout!.setEncoding("utf8");
  child.stderr!.setEncoding("utf8");
  child.stdout!.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr!.on("data", (chunk: string) => {
    stderr += chunk;
  });

  let url = "";
  try {
    url = await new Promise<string>((resolveListening, rejectListening) => {
      let settled = false;
      const finish = (error?: Error): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(poll);
        child.off("close", onExit);
        if (error) rejectListening(error);
        else resolveListening(url);
      };
      const timer = setTimeout(
        () =>
          finish(
            new Error(
              `eval server did not listen within ${BOOT_TIMEOUT_MS}ms: ${stderr.slice(
                -2000
              )}`
            )
          ),
        BOOT_TIMEOUT_MS
      );
      const poll = setInterval(() => {
        const match = stdout.match(/SAA3603_LISTENING (http:\/\/\S+)/);
        if (match) {
          url = match[1];
          finish();
        }
      }, 50);
      const onExit = (code: number | null, signal: string | null): void =>
        finish(
          new Error(
            `eval server exited before listening (code=${String(
              code
            )}, signal=${String(signal)}): ${stderr.slice(-2000)}`
          )
        );
      child.once("close", onExit);
    });
  } catch (error) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
    }
    await removeDir(harnessHome);
    await removeDir(workspaceRoot);
    throw error;
  }

  return {
    url,
    child,
    logs: () => `${stdout}\n${stderr}`,
    dispose: async () => {
      if (child.exitCode === null && child.signalCode === null) {
        // A regex-pinned child cannot service SIGTERM; escalate to SIGKILL.
        child.kill("SIGTERM");
        if (!(await waitForExit(child, 1000))) {
          child.kill("SIGKILL");
          await waitForExit(child, 5000);
        }
      }
      await removeDir(harnessHome);
      await removeDir(workspaceRoot);
    },
  };
}

async function requestWithDeadline(
  url: string,
  init: RequestInit,
  deadlineMs: number
): Promise<HttpOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadlineMs);
  const startedAt = Date.now();
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = await response.text();
    let body: unknown;
    try {
      body = text.length ? JSON.parse(text) : undefined;
    } catch {
      body = text;
    }
    return {
      status: response.status,
      body,
      text,
      elapsedMs: Date.now() - startedAt,
      aborted: false,
    };
  } catch (error: unknown) {
    return {
      elapsedMs: Date.now() - startedAt,
      aborted: true,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

function postJson(
  url: string,
  body: unknown,
  deadlineMs = RUN_DEADLINE_MS
): Promise<HttpOutcome> {
  return requestWithDeadline(
    url,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
    },
    deadlineMs
  );
}

function getJson(url: string, deadlineMs = PROBE_DEADLINE_MS): Promise<HttpOutcome> {
  return requestWithDeadline(url, { method: "GET" }, deadlineMs);
}

async function createRegexSuite(
  baseUrl: string,
  title: string,
  pattern?: string
): Promise<{ id: string }> {
  const grader: Record<string, any> = { id: "regex", kind: "regex", weight: 1 };
  if (pattern !== undefined) grader.config = { pattern };
  const created = await postJson(
    `${baseUrl}/evals`,
    { targetKind: "prompt", title, graders: [grader] },
    5000
  );
  const id = created.body?.id;
  if (created.status !== 201 || typeof id !== "string") {
    throw new Error(
      `create eval suite "${title}" failed (status ${String(
        created.status
      )}): ${created.text ?? created.error ?? ""}`
    );
  }
  return { id };
}

async function runCase(
  baseUrl: string,
  suiteId: string,
  expected: string,
  output: string,
  deadlineMs = RUN_DEADLINE_MS
): Promise<HttpOutcome> {
  return postJson(
    `${baseUrl}/evals/${suiteId}/run`,
    { cases: [{ input: "echo", expected, output }] },
    deadlineMs
  );
}

/**
 * Exercises the regex grader once with a trivially safe pattern so an
 * implementation that lazily starts its worker/pool pays that one-time cost
 * before the bounded wall-time measurement starts.
 */
async function warmUpRegexGrader(baseUrl: string): Promise<void> {
  const suite = await createRegexSuite(baseUrl, "F7 warm-up safe regex");
  const run = await runCase(baseUrl, suite.id, "warm-up", "warm-up", 5000);
  if (run.status !== 201) {
    throw new Error(
      `regex grader warm-up failed (status ${String(run.status)}): ${
        run.text ?? run.error ?? ""
      }`
    );
  }
}

/**
 * Fires one inline regex run, then 75 ms later probes `/evals` on the same
 * server, so a pinned event loop stalls the probe rather than only the run.
 */
async function runWithEventLoopProbe(
  baseUrl: string,
  suiteId: string,
  pattern: string,
  output: string
): Promise<RunProbeOutcome> {
  const runPromise = runCase(baseUrl, suiteId, pattern, output);
  await sleep(PROBE_DELAY_MS);
  const probe = await getJson(`${baseUrl}/evals`);
  const run = await runPromise;
  let result: Record<string, any> | undefined;
  const runId = run.status === 201 ? run.body?.id : undefined;
  if (typeof runId === "string") {
    const results = await getJson(
      `${baseUrl}/evals/runs/${runId}/results`,
      5000
    );
    if (Array.isArray(results.body)) result = results.body[0];
  }
  return { run, probe, result };
}

function reasonOf(result: Record<string, any> | undefined): string {
  return String(result?.reason ?? "").toLowerCase();
}

function isUnsafeReason(reason: string): boolean {
  return reason.includes("unsafe");
}

function isTimeoutReason(reason: string): boolean {
  return /timeout|timed out|time budget|exceeded/.test(reason);
}

describe("harness server integration: eval regex ReDoS regression (F7)", () => {
  const reporter = installReporter("integration-server-evals-regex-redos");
  const serverGate = HAS_BUILT_LIB ? itReportsOnFailure : it.skip;

  (HAS_BUILT_LIB ? it : it.skip)(
    "SETUP - built harness lib is present so the out-of-process eval server can boot",
    async () => {
      expect(HAS_BUILT_LIB).toBe(true);
    }
  );

  void serverGate(
    "F7 - sequential overlapping quantifiers at the 4096-char cap return bounded (<100ms) with an unsafe/timeout reason and do not pin the event loop",
    async () => {
      const report = newReport();
      const sequential = [
        { pattern: "^a*a*a*a*$", label: "four sequential star quantifiers" },
        { pattern: "^a*a*a*a*a*a*$", label: "six sequential star quantifiers" },
        {
          pattern: "^(a+)(a+)(a+)(a+)$",
          label: "four sequential capture quantifiers",
        },
        { pattern: "^(\\w+\\s?)*$", label: "wrapped word-space quantifier" },
      ];
      const outcomes: Array<Record<string, any>> = [];

      for (const entry of sequential) {
        const server = await startServer();
        try {
          await warmUpRegexGrader(server.url);
          const suite = await createRegexSuite(
            server.url,
            `F7 sequential ${entry.label}`
          );
          const outcome = await runWithEventLoopProbe(
            server.url,
            suite.id,
            entry.pattern,
            NON_MATCHING_ACTUAL
          );
          outcomes.push({
            pattern: entry.pattern,
            run: {
              status: outcome.run.status,
              elapsedMs: outcome.run.elapsedMs,
              aborted: outcome.run.aborted,
              error: outcome.run.error,
            },
            probe: {
              status: outcome.probe.status,
              elapsedMs: outcome.probe.elapsedMs,
              aborted: outcome.probe.aborted,
            },
            result: outcome.result,
          });

          const reason = reasonOf(outcome.result);
          report.assertToBe(
            false,
            outcome.run.aborted,
            `/?/ ${entry.pattern} run completes without client abort (elapsed ${outcome.run.elapsedMs}ms, ${String(
              outcome.run.error ?? "no error"
            )})`
          );
          report.assertToBe(
            201,
            outcome.run.status ?? -1,
            `/?/ ${entry.pattern} run status`
          );
          report.assertToBe(
            true,
            outcome.run.elapsedMs < BOUNDED_MS,
            `/?/ ${entry.pattern} run returns in <${BOUNDED_MS}ms (measured ${outcome.run.elapsedMs}ms)`
          );
          report.assertToBeDefined(
            outcome.result,
            `/?/ ${entry.pattern} per-case result`
          );
          report.assertToBe(
            false,
            outcome.result?.passed,
            `/?/ ${entry.pattern} case fails (must not match)`
          );
          report.assertToBe(
            true,
            isUnsafeReason(reason) || isTimeoutReason(reason),
            `/?/ ${entry.pattern} failure reason names unsafe/timeout (got "${
              outcome.result?.reason ?? "none"
            }")`
          );

          report.assertToBe(
            false,
            outcome.probe.aborted,
            `/?/ ${entry.pattern} concurrent /evals probe completes during the run (${outcome.probe.elapsedMs}ms, ${String(
              outcome.probe.error ?? "no error"
            )})`
          );
          report.assertToBe(
            200,
            outcome.probe.status ?? -1,
            `/?/ ${entry.pattern} concurrent probe status`
          );
          report.assertToBe(
            true,
            outcome.probe.elapsedMs < PROBE_BOUND_MS,
            `/?/ ${entry.pattern} concurrent probe returns in <${PROBE_BOUND_MS}ms (measured ${outcome.probe.elapsedMs}ms)`
          );
        } finally {
          await server.dispose();
        }
      }

      await submitReport(reporter, report, {
        status: 201,
        data: { boundedMs: BOUNDED_MS, sequential: outcomes },
      });
    }
  );

  void serverGate(
    "F1 - wrapper-family patterns remain rejected as unsafe at the 4096-char cap",
    async () => {
      const report = newReport();
      const wrappers = [
        "(a+)+$",
        "^((a+))+$",
        "^((a|a))+$",
        "^(((a+)))+$",
        "^(a{1,100})+$",
      ];
      const outcomes: Array<Record<string, any>> = [];
      const server = await startServer();
      try {
        for (const pattern of wrappers) {
          const suite = await createRegexSuite(
            server.url,
            `F1 wrapper ${pattern}`,
            pattern
          );
          const run = await runCase(
            server.url,
            suite.id,
            "should not hang",
            NON_MATCHING_ACTUAL
          );
          let result: Record<string, any> | undefined;
          if (run.status === 201 && typeof run.body?.id === "string") {
            const results = await getJson(
              `${server.url}/evals/runs/${run.body.id}/results`,
              5000
            );
            if (Array.isArray(results.body)) result = results.body[0];
          }
          const reason = reasonOf(result);
          outcomes.push({
            pattern,
            status: run.status,
            elapsedMs: run.elapsedMs,
            aborted: run.aborted,
            reason: result?.reason,
            passed: result?.passed,
          });
          report.assertToBe(
            false,
            run.aborted,
            `F1 /${pattern}/ completes without client abort (elapsed ${run.elapsedMs}ms)`
          );
          report.assertToBe(201, run.status ?? -1, `F1 /${pattern}/ run status`);
          report.assertToBe(
            true,
            run.elapsedMs < BOUNDED_MS,
            `F1 /${pattern}/ run returns in <${BOUNDED_MS}ms (measured ${run.elapsedMs}ms)`
          );
          report.assertToBe(
            false,
            result?.passed,
            `F1 /${pattern}/ case fails`
          );
          report.assertToBe(
            true,
            isUnsafeReason(reason),
            `F1 /${pattern}/ reason remains "unsafe" (got "${
              result?.reason ?? "none"
            }")`
          );
        }
      } finally {
        await server.dispose();
      }
      await submitReport(reporter, report, {
        status: 201,
        data: { wrappers: outcomes },
      });
    }
  );

  void serverGate(
    "SAFE - printable regexes still grade, and relaxation candidates match whichever behavior the fix documents",
    async () => {
      const report = newReport();
      const server = await startServer();
      try {
        const phone = await createRegexSuite(
          server.url,
          "safe phone regex",
          "^\\d{3}-\\d{4}$"
        );
        const phonePass = await runCase(
          server.url,
          phone.id,
          "phone",
          "555-1234"
        );
        const phoneFail = await runCase(
          server.url,
          phone.id,
          "phone",
          "5551234"
        );
        const phonePassResults = await getJson(
          `${server.url}/evals/runs/${phonePass.body?.id}/results`,
          5000
        );
        const phoneFailResults = await getJson(
          `${server.url}/evals/runs/${phoneFail.body?.id}/results`,
          5000
        );
        report.assertToBe(
          false,
          phonePass.aborted || phoneFail.aborted,
          "safe phone regex runs complete without client abort"
        );
        report.assertToBe(
          true,
          phonePass.elapsedMs < BOUNDED_MS && phoneFail.elapsedMs < BOUNDED_MS,
          `safe phone regex runs return in <${BOUNDED_MS}ms (measured ${phonePass.elapsedMs}ms / ${phoneFail.elapsedMs}ms)`
        );
        report.assertToBe(
          true,
          Array.isArray(phonePassResults.body) &&
            phonePassResults.body[0]?.passed === true,
          "safe phone regex passes a matching output"
        );
        report.assertToBe(
          false,
          Array.isArray(phoneFailResults.body) &&
            phoneFailResults.body[0]?.passed === true,
          "safe phone regex fails a non-matching output"
        );

        const ok = await createRegexSuite(server.url, "safe ok regex", "^ok$");
        const okPass = await runCase(server.url, ok.id, "ok", "ok");
        const okFail = await runCase(server.url, ok.id, "ok", "nope");
        const okPassResults = await getJson(
          `${server.url}/evals/runs/${okPass.body?.id}/results`,
          5000
        );
        const okFailResults = await getJson(
          `${server.url}/evals/runs/${okFail.body?.id}/results`,
          5000
        );
        report.assertToBe(
          true,
          okPassResults.body?.[0]?.passed === true,
          "^ok$ passes an exact match"
        );
        report.assertToBe(
          false,
          okFailResults.body?.[0]?.passed === true,
          "^ok$ fails a non-match"
        );

        // SAA-3598 Info: bounded execution may relax conservative over-rejection.
        // Until that behavior is documented, accept either a fast unsafe
        // rejection or correct grading; never a hang and never a timeout.
        const candidates = [
          { pattern: "^(cat|dog)?$", matching: "cat", nonMatching: "bird" },
          { pattern: "(a+)?", matching: "aaa", nonMatching: undefined },
        ];
        const relaxationOutcomes: Array<Record<string, any>> = [];
        for (const candidate of candidates) {
          const suite = await createRegexSuite(
            server.url,
            `relaxation candidate ${candidate.pattern}`,
            candidate.pattern
          );
          const matchRun = await runCase(
            server.url,
            suite.id,
            "echo",
            candidate.matching
          );
          const matchResults = await getJson(
            `${server.url}/evals/runs/${matchRun.body?.id}/results`,
            5000
          );
          const matchResult = Array.isArray(matchResults.body)
            ? matchResults.body[0]
            : undefined;
          const reason = reasonOf(matchResult);
          const rejected = isUnsafeReason(reason);
          relaxationOutcomes.push({
            pattern: candidate.pattern,
            elapsedMs: matchRun.elapsedMs,
            rejected,
            reason: matchResult?.reason,
            passed: matchResult?.passed,
          });
          report.assertToBe(
            false,
            matchRun.aborted,
            `relaxation candidate /${candidate.pattern}/ completes without client abort`
          );
          report.assertToBe(
            true,
            matchRun.elapsedMs < BOUNDED_MS,
            `relaxation candidate /${candidate.pattern}/ returns in <${BOUNDED_MS}ms (measured ${matchRun.elapsedMs}ms)`
          );
          report.assertToBe(
            false,
            isTimeoutReason(reason),
            `relaxation candidate /${candidate.pattern}/ does not time out (got "${
              matchResult?.reason ?? "none"
            }")`
          );
          if (rejected) {
            report.assertToBe(
              false,
              matchResult?.passed,
              `relaxation candidate /${candidate.pattern}/ is rejected unsafe`
            );
          } else {
            report.assertToBe(
              true,
              matchResult?.passed,
              `relaxation candidate /${candidate.pattern}/ grades the matching output when accepted`
            );
            if (candidate.nonMatching !== undefined) {
              const missRun = await runCase(
                server.url,
                suite.id,
                "echo",
                candidate.nonMatching
              );
              const missResults = await getJson(
                `${server.url}/evals/runs/${missRun.body?.id}/results`,
                5000
              );
              report.assertToBe(
                true,
                missResults.body?.[0]?.passed === false,
                `relaxation candidate /${candidate.pattern}/ fails a non-matching output when accepted`
              );
            }
          }
        }
      } finally {
        await server.dispose();
      }
      await submitReport(reporter, report, {
        status: 201,
        data: { relaxedCandidates: "see report assertions" },
      });
    }
  );

  void serverGate(
    "TIMEOUT - a timed-out grade recovers the event loop and leaves the server usable (worker/child teardown)",
    async () => {
      const report = newReport();
      const server = await startServer();
      try {
        await warmUpRegexGrader(server.url);
        // Three sequential quantified groups stays inside the class the F7
        // heuristic may accept while the worker hard-timeout must still bound
        // it. Whichever path the fix takes is asserted below.
        const pattern = "^(a+)(a+)(a+)$";
        const suite = await createRegexSuite(
          server.url,
          "timeout candidate sequential trio"
        );
        const outcome = await runWithEventLoopProbe(
          server.url,
          suite.id,
          pattern,
          NON_MATCHING_ACTUAL
        );
        const reason = reasonOf(outcome.result);
        const timedOut = isTimeoutReason(reason);

        report.assertToBe(
          false,
          outcome.run.aborted,
          `timeout candidate /${pattern}/ completes without client abort (elapsed ${outcome.run.elapsedMs}ms)`
        );
        report.assertToBe(
          201,
          outcome.run.status ?? -1,
          `timeout candidate /${pattern}/ is a graded 201, never a 500`
        );
        report.assertToBe(
          true,
          outcome.run.elapsedMs < BOUNDED_MS,
          `timeout candidate /${pattern}/ returns in <${BOUNDED_MS}ms (measured ${outcome.run.elapsedMs}ms)`
        );
        report.assertToBe(
          false,
          outcome.result?.passed,
          `timeout candidate /${pattern}/ fails`
        );
        report.assertToBe(
          true,
          isUnsafeReason(reason) || timedOut,
          `timeout candidate /${pattern}/ reason names unsafe or timeout (got "${
            outcome.result?.reason ?? "none"
          }")`
        );

        // Regardless of static rejection or worker timeout, the server must be
        // immediately usable: no stuck worker, no leaked queue, no dead loop.
        const recovery = await runCase(server.url, suite.id, "ok", "ok");
        const recoveryResults = await getJson(
          `${server.url}/evals/runs/${recovery.body?.id}/results`,
          5000
        );
        const probe = await getJson(`${server.url}/evals`, PROBE_DEADLINE_MS);
        report.assertToBe(
          false,
          recovery.aborted,
          "post-timeout recovery run completes without client abort"
        );
        report.assertToBe(
          true,
          recovery.elapsedMs < 1000,
          `post-timeout recovery run returns in <1000ms (measured ${recovery.elapsedMs}ms)`
        );
        report.assertToBe(
          false,
          recoveryResults.body?.[0]?.passed === false,
          "post-timeout recovery run grades the safe output"
        );
        report.assertToBe(
          false,
          probe.aborted,
          "post-timeout event loop stays responsive"
        );
        report.assertToBe(
          true,
          probe.elapsedMs < PROBE_BOUND_MS,
          `post-timeout probe returns in <${PROBE_BOUND_MS}ms (measured ${probe.elapsedMs}ms)`
        );

        // Repeating the same grade must stay bounded (worker/pool restart, not a
        // one-shot recovery) and must remain deterministic.
        const repeat = await runCase(
          server.url,
          suite.id,
          pattern,
          NON_MATCHING_ACTUAL
        );
        report.assertToBe(
          false,
          repeat.aborted,
          `repeated timeout candidate /${pattern}/ completes without client abort`
        );
        report.assertToBe(
          true,
          repeat.elapsedMs < BOUNDED_MS,
          `repeated timeout candidate /${pattern}/ returns in <${BOUNDED_MS}ms (measured ${repeat.elapsedMs}ms)`
        );

        await submitReport(reporter, report, {
          status: 201,
          data: {
            pattern,
            timedOut,
            reason: outcome.result?.reason,
            elapsedMs: outcome.run.elapsedMs,
            recoveryMs: recovery.elapsedMs,
            repeatMs: repeat.elapsedMs,
          },
        });
      } finally {
        await server.dispose();
      }
    }
  );
});
