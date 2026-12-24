/**
 * @module harness-sandbox-bwrap/tests/integration/subprocess-bwrap.test
 * @summary Integration coverage wiring the real core `SandboxPolicyService`
 * and `SubprocessService` to the real Bubblewrap provider: a denied write
 * fails closed, an unavailable runner rejects before the process starts, and
 * the default (plugin-disabled) policy stays logical-only.
 */
import { afterEach, beforeAll, beforeEach, describe } from "vitest";
import "reflect-metadata";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  itReportsOnFailure,
  ReportExpect,
  TestReporter,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import {
  SandboxPolicyService,
  classifySandboxConfinedRun,
  type SandboxProviderLike,
} from "../../../../src/backend/core/tools/SandboxPolicy";
import {
  SubprocessService,
  type SubprocessRunRequest,
  type SubprocessRunResult,
  type SubprocessRunner,
} from "../../../../src/backend/core/tools/SubprocessService";
import type { ToolExecutionContext } from "../../../../src/backend/core/tools/Tool";
import { createSandboxBwrapBundle } from "../../src/backend/bundle";
import { BwrapSandboxProvider } from "../../src/backend/BwrapSandboxProvider";
import { isSandboxBwrapUnavailable } from "../../src/shared/errors";

class CapturingRunner implements SubprocessRunner {
  readonly requests: SubprocessRunRequest[] = [];
  calls = 0;

  constructor(private readonly result: Partial<SubprocessRunResult> = {}) {}

  async run(request: SubprocessRunRequest): Promise<SubprocessRunResult> {
    this.calls += 1;
    this.requests.push(request);
    return {
      stdout: "",
      stderr: "",
      stdoutTruncated: false,
      stderrTruncated: false,
      stdoutTotalBytes: 0,
      stderrTotalBytes: 0,
      exitCode: 0,
      signal: null,
      ...this.result,
    };
  }

  get argv(): readonly string[] | undefined {
    return this.requests.at(-1)?.argv;
  }
}

function toolContext(workspaceRoot: string): ToolExecutionContext {
  return {
    sessionId: "sess-sandbox-bwrap",
    workspaceRoot,
    workingDirectory: workspaceRoot,
  };
}

function collector(effects: Array<() => void>) {
  return {
    effect(disposer: () => void): void {
      effects.push(disposer);
    },
  };
}

function disposeAll(effects: Array<() => void>): void {
  for (const dispose of effects.splice(0).reverse()) dispose();
}

async function capture<T>(
  promise: Promise<T>
): Promise<{ value?: T; error?: unknown }> {
  try {
    return { value: await promise };
  } catch (error: unknown) {
    return { error };
  }
}

describe("SAA-4357-T - sandbox-bwrap subprocess confinement", () => {
  let reporter: TestReporter;
  let workspaceRoot: string;
  let service: SandboxPolicyService;

  beforeAll(() => {
    reporter = new TestReporter("sandbox-bwrap-integration-subprocess");
    setReporter(reporter);
  });

  beforeEach(() => {
    workspaceRoot = mkdtempSync(join(tmpdir(), "sandbox-bwrap-int-"));
    service = Service.get<SandboxPolicyService>("harness-sandbox-policy");
    service.configure({ defaultMode: "read-only", workspaceRoot });
  });

  afterEach(async () => {
    await service.dispose();
    rmSync(workspaceRoot, { recursive: true, force: true });
  });

  void itReportsOnFailure(
    "STEP-1 - a denied write fails closed with full enforcement through the subprocess seam",
    async () => {
      const report = new ReportExpect();
      const effects: Array<() => void> = [];
      try {
        createSandboxBwrapBundle({
          platform: "linux",
          probe: () => true,
        }).register(collector(effects));
        const runner = new CapturingRunner({
          exitCode: 1,
          stderr: "write: Read-only file system",
          stderrTotalBytes: 27,
        });
        const subprocess = new SubprocessService({ runner, sandbox: service });
        const result = await subprocess.run(
          ["touch", "/etc/blocked"],
          toolContext(workspaceRoot)
        );
        const argv = runner.argv ?? [];
        const separator = argv.indexOf("--");
        report.assertToBe(1, result.exitCode, "exitCode");
        report.assertToBe(true, result.sandboxDenied, "sandboxDenied");
        report.assertToBe("full", result.sandboxEnforcement, "sandboxEnforcement");
        report.assertToBe("read-only", result.sandboxMode, "sandboxMode");
        report.assertToBe("bwrap", argv[0], "program");
        report.assertToEqual(
          ["touch", "/etc/blocked"],
          separator >= 0 ? argv.slice(separator + 1) : [],
          "commandTail"
        );
        await reportObjects(reporter, report, {
          result,
          argv: [...argv],
        });
      } finally {
        disposeAll(effects);
      }
    }
  );

  void itReportsOnFailure(
    "STEP-2 - an unavailable runner rejects before the subprocess is invoked",
    async () => {
      const report = new ReportExpect();
      const effects: Array<() => void> = [];
      try {
        createSandboxBwrapBundle({
          platform: "linux",
          probe: () => false,
        }).register(collector(effects));
        const runner = new CapturingRunner();
        const subprocess = new SubprocessService({ runner, sandbox: service });
        const outcome = await capture(
          subprocess.run(["touch", "/etc/blocked"], toolContext(workspaceRoot))
        );
        const error = outcome.error as {
          sandboxCode?: string;
          code?: number;
          message?: string;
        };
        report.assertToBeDefined(outcome.error, "error");
        report.assertToBe("SANDBOX_UNAVAILABLE", error.sandboxCode, "sandboxCode");
        report.assertToBe(503, error.code, "httpStatus");
        report.assertToBe(0, runner.calls, "runnerCalls");
        await reportObjects(reporter, report, {
          message: error.message,
          runnerCalls: runner.calls,
        });
      } finally {
        disposeAll(effects);
      }
    }
  );

  void itReportsOnFailure(
    "STEP-3 - the default service without an OS runner fails closed for a confined mode",
    async () => {
      const report = new ReportExpect();
      const base = new SandboxPolicyService();
      base.configure({ defaultMode: "read-only", workspaceRoot });
      try {
        const blocked = await capture(
          base.confine(["echo", "hi"], {
            mode: "read-only",
            workspaceRoot,
          })
        );
        const error = blocked.error as {
          sandboxCode?: string;
          code?: number;
          message?: string;
        };
        report.assertToBeDefined(blocked.error, "confinedError");
        report.assertToBe(
          "SANDBOX_UNAVAILABLE",
          error.sandboxCode,
          "sandboxCode"
        );
        report.assertToBe(503, error.code, "httpStatus");

        const passThrough = await base.confine(["echo", "hi"], {
          mode: "danger-full-access",
          workspaceRoot,
        });
        report.assertToEqual(["echo", "hi"], passThrough.argv, "argv");
        report.assertToBe(
          false,
          passThrough.argv.includes("bwrap"),
          "bwrapPresent"
        );
        report.assertToBe(
          0,
          passThrough.denialSignatures.length,
          "denialSignatures"
        );
        await reportObjects(reporter, report, {
          message: error.message,
          argv: passThrough.argv,
        });
      } finally {
        await base.dispose();
      }
    }
  );

  void itReportsOnFailure(
    "STEP-4 - a partial provider fails closed for a confined mode but allows danger-full-access",
    async () => {
      const report = new ReportExpect();
      const partialProvider: SandboxProviderLike = {
        async confine(argv) {
          return {
            argv: [...argv],
            enforcement: "partial",
            denialSignatures: [],
            runnerFailureRules: [],
          };
        },
      };
      const local = new SandboxPolicyService(async () => partialProvider);
      local.configure({ defaultMode: "read-only", workspaceRoot });
      const runner = new CapturingRunner();
      const subprocess = new SubprocessService({ runner, sandbox: local });
      try {
        const blocked = await capture(
          subprocess.run(["touch", "/etc/blocked"], toolContext(workspaceRoot))
        );
        const error = blocked.error as {
          sandboxCode?: string;
          code?: number;
          message?: string;
        };
        report.assertToBeDefined(blocked.error, "confinedError");
        report.assertToBe(
          "SANDBOX_UNAVAILABLE",
          error.sandboxCode,
          "sandboxCode"
        );
        report.assertToBe(503, error.code, "httpStatus");
        report.assertToBe(0, runner.calls, "runnerCallsBlocked");

        local.setMode("sess-sandbox-bwrap", "danger-full-access");
        const allowed = await subprocess.execute(
          ["echo", "full"],
          toolContext(workspaceRoot)
        );
        report.assertToBe(1, runner.calls, "runnerCallsAllowed");
        report.assertToBe(
          true,
          String(allowed.content).includes("danger-full-access (passthrough)"),
          "passthroughReporting"
        );
        await reportObjects(reporter, report, {
          message: error.message,
          runnerCalls: runner.calls,
        });
      } finally {
        await local.dispose();
      }
    }
  );

  void itReportsOnFailure(
    "STEP-5 - a real bwrap read-only denial is classified as a denial (when bwrap is usable)",
    async () => {
      const report = new ReportExpect();
      const provider = new BwrapSandboxProvider({ platform: "linux" });
      let confined;
      try {
        confined = await provider.confine(
          ["sh", "-c", `echo nope > ${join(workspaceRoot, "blocked.txt")}`],
          { mode: "read-only", workspaceRoot }
        );
      } catch (error: unknown) {
        if (isSandboxBwrapUnavailable(error)) {
          report.assertToBe(true, true, "skippedNoUsableBwrap");
          await reportObjects(reporter, report, {
            reason: "no usable bwrap on this host; fail-closed is proven by STEP-2",
          });
          return;
        }
        throw error;
      }
      const run = spawnSync(confined.argv[0], confined.argv.slice(1), {
        encoding: "utf8",
        timeout: 10_000,
      });
      const verdict = classifySandboxConfinedRun(
        run.status,
        run.stderr ?? "",
        confined
      );
      report.assertToBe(undefined, verdict.runnerFailure, "runnerFailure");
      report.assertToBe(true, verdict.denied, "denied");
      report.assertToBe("full", confined.enforcement, "enforcement");
      await reportObjects(reporter, report, {
        status: run.status,
        stderr: run.stderr,
        verdict,
      });
    }
  );
});
