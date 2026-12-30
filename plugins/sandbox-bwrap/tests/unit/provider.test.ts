/**
 * @module harness-sandbox-bwrap/tests/unit/provider.test
 * @summary Unit coverage for the fail-closed availability detection, the
 * pass-through mode, and writable-root validation of the Bubblewrap provider.
 */
import { beforeAll, describe } from "vitest";
import "reflect-metadata";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  itReportsOnFailure,
  ReportExpect,
  TestReporter,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import { BwrapSandboxProvider } from "../../src/backend/BwrapSandboxProvider";
import {
  SandboxBwrapInvalidRootError,
  SandboxBwrapUnavailableError,
} from "../../src/shared/errors";

async function capture<T>(
  promise: Promise<T>
): Promise<{ value?: T; error?: unknown }> {
  try {
    return { value: await promise };
  } catch (error: unknown) {
    return { error };
  }
}

describe("SAA-4357-T - sandbox-bwrap provider fail-closed detection", () => {
  let reporter: TestReporter;

  beforeAll(() => {
    reporter = new TestReporter("sandbox-bwrap-unit-provider");
    setReporter(reporter);
  });

  void itReportsOnFailure(
    "STEP-1 - a non-linux platform reports the runner unavailable without an argv",
    async () => {
      const report = new ReportExpect();
      const provider = new BwrapSandboxProvider({
        platform: "darwin",
        probe: () => true,
      });
      const outcome = await capture(
        provider.confine(["echo", "hi"], {
          mode: "read-only",
          workspaceRoot: "/repo",
        })
      );
      const error = outcome.error as SandboxBwrapUnavailableError;
      report.assertToBe(undefined, outcome.value, "argv");
      report.assertToBe(
        true,
        error instanceof SandboxBwrapUnavailableError,
        "instance"
      );
      report.assertToBe("SANDBOX_UNAVAILABLE", error.sandboxCode, "sandboxCode");
      report.assertToBe(503, error.code, "httpStatus");
      report.assertToBe("SandboxUnavailableError", error.name, "name");
      await reportObjects(reporter, report, {
        message: error.message,
      });
    }
  );

  void itReportsOnFailure(
    "STEP-2 - linux without a usable bwrap reports the runner unavailable",
    async () => {
      const report = new ReportExpect();
      const provider = new BwrapSandboxProvider({
        platform: "linux",
        probe: () => false,
      });
      const outcome = await capture(
        provider.confine(["echo", "hi"], {
          mode: "read-only",
          workspaceRoot: "/repo",
        })
      );
      const error = outcome.error as SandboxBwrapUnavailableError;
      report.assertToBe(undefined, outcome.value, "argv");
      report.assertToBe(
        true,
        error instanceof SandboxBwrapUnavailableError,
        "instance"
      );
      report.assertToBe("SANDBOX_UNAVAILABLE", error.sandboxCode, "sandboxCode");
      report.assertToBe(503, error.code, "httpStatus");
      report.assertToContain(error.message, "unconfined", "message");
      await reportObjects(reporter, report, {
        message: error.message,
      });
    }
  );

  void itReportsOnFailure(
    "STEP-3 - linux with a usable bwrap returns the full confined argv",
    async () => {
      const report = new ReportExpect();
      const provider = new BwrapSandboxProvider({
        platform: "linux",
        probe: () => true,
      });
      const confined = await provider.confine(["echo", "hi"], {
        mode: "read-only",
        workspaceRoot: "/repo",
      });
      const separator = confined.argv.indexOf("--");
      const tail = separator >= 0 ? confined.argv.slice(separator + 1) : [];
      report.assertToBe("full", confined.enforcement, "enforcement");
      report.assertToBe("bwrap", confined.argv[0], "program");
      report.assertToBeGreaterThan(0, separator, "separator");
      report.assertToEqual(["echo", "hi"], tail, "commandTail");
      report.assertToContain(
        confined.denialSignatures,
        "read-only file system",
        "denialSignatures"
      );
      report.assertToBe(
        true,
        confined.runnerFailureRules.some((rule) =>
          (rule.leadingSignatures ?? []).includes("bwrap: ")
        ),
        "runnerFailureRules"
      );
      await reportObjects(reporter, report, { argv: confined.argv });
    }
  );

  void itReportsOnFailure(
    "STEP-4 - danger-full-access passes through on any platform without bwrap",
    async () => {
      const report = new ReportExpect();
      const provider = new BwrapSandboxProvider({
        platform: "darwin",
        probe: () => true,
      });
      const confined = await provider.confine(["/bin/ls", "-la"], {
        mode: "danger-full-access",
        workspaceRoot: "/repo",
      });
      report.assertToBe("none", confined.enforcement, "enforcement");
      report.assertToEqual(["/bin/ls", "-la"], confined.argv, "argv");
      report.assertToBe(false, confined.argv.includes("bwrap"), "bwrapPresent");
      await reportObjects(reporter, report, { argv: confined.argv });
    }
  );

  void itReportsOnFailure(
    "STEP-5 - a relative workspace root is rejected as invalid",
    async () => {
      const report = new ReportExpect();
      const provider = new BwrapSandboxProvider({
        platform: "linux",
        probe: () => true,
      });
      const outcome = await capture(
        provider.confine(["true"], {
          mode: "read-only",
          workspaceRoot: "relative/workspace",
        })
      );
      const error = outcome.error as SandboxBwrapInvalidRootError;
      report.assertToBe(undefined, outcome.value, "argv");
      report.assertToBe(
        true,
        error instanceof SandboxBwrapInvalidRootError,
        "instance"
      );
      report.assertToBe("SANDBOX_INVALID_ROOT", error.sandboxCode, "sandboxCode");
      report.assertToBe(400, error.code, "httpStatus");
      await reportObjects(reporter, report, {
        message: error.message,
      });
    }
  );

  void itReportsOnFailure(
    "STEP-6 - a symlinked additional writable root is rejected",
    async () => {
      const report = new ReportExpect();
      const root = mkdtempSync(join(tmpdir(), "sandbox-bwrap-root-"));
      const target = mkdtempSync(join(tmpdir(), "sandbox-bwrap-target-"));
      const link = join(root, "linked-grant");
      try {
        symlinkSync(target, link, "dir");
        const provider = new BwrapSandboxProvider({
          platform: "linux",
          probe: () => true,
        });
        const outcome = await capture(
          provider.confine(["touch", "file"], {
            mode: "workspace-write",
            workspaceRoot: root,
            additionalWritableRoots: [link],
          })
        );
        const error = outcome.error as SandboxBwrapInvalidRootError;
        report.assertToBe(undefined, outcome.value, "argv");
        report.assertToBe(
          true,
          error instanceof SandboxBwrapInvalidRootError,
          "instance"
        );
        report.assertToBe(
          "SANDBOX_INVALID_ROOT",
          error.sandboxCode,
          "sandboxCode"
        );
        report.assertToBe(400, error.code, "httpStatus");
        report.assertToContain(error.message, "symlinked", "message");
        await reportObjects(reporter, report, { message: error.message });
      } finally {
        rmSync(root, { recursive: true, force: true });
        rmSync(target, { recursive: true, force: true });
      }
    }
  );

  void itReportsOnFailure(
    "STEP-7 - the availability probe is cached and reset by dispose",
    async () => {
      const report = new ReportExpect();
      let calls = 0;
      const provider = new BwrapSandboxProvider({
        platform: "linux",
        probe: () => {
          calls += 1;
          return true;
        },
      });
      const policy = {
        mode: "read-only" as const,
        workspaceRoot: "/repo",
      };
      await provider.confine(["true"], policy);
      await provider.confine(["true"], policy);
      report.assertToBe(1, calls, "cachedCalls");
      provider.dispose();
      await provider.confine(["true"], policy);
      report.assertToBe(2, calls, "reprobedAfterDispose");
      await reportObjects(reporter, report, { calls });
    }
  );
});
