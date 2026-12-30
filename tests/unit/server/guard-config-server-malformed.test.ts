import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import { describe } from "vitest";

delete process.env.HARNESS__GUARD__MODE;
process.env.HARNESS__GUARD = "bogus";

interface NamedFailure {
  code?: number;
  message?: string;
  stack?: string;
}

function capture(action: () => unknown): NamedFailure | undefined {
  try {
    action();
  } catch (error) {
    return error as NamedFailure;
  }
  return undefined;
}

describe("guard configuration: malformed live server env", () => {
  const reporter = installReporter("unit-guard-config-server-malformed");

  void itReportsOnFailure(
    "STEP 1 - HARNESS__GUARD=bogus throws ConfigurationError at server configuration time",
    async () => {
      const report = newReport();
      const { resolveToolGuardMode } = await import("../../../src/backend/core/config");

      const failure = capture(() => resolveToolGuardMode());

      report.assertToBeDefined(failure, "server env threw");
      report.assertToBe(400, failure?.code, "server env error status");
      report.assertToContain(
        String(failure?.stack ?? ""),
        "[ConfigurationError]",
        "server env error name"
      );
      report.assertToContain(
        String(failure?.stack ?? ""),
        "bogus",
        "server env error names the value"
      );

      await submitReport(reporter, report, { status: 200, data: { failure } });
    }
  );
});
