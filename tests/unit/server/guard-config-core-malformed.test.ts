import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import { describe } from "vitest";

delete process.env.HARNESS__GUARD;
process.env.HARNESS__GUARD__MODE = "bogus";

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

describe("guard configuration: malformed core tool env", () => {
  const reporter = installReporter("unit-guard-config-core-malformed");

  void itReportsOnFailure(
    "STEP 1 - HARNESS__GUARD__MODE=bogus throws ConfigurationError instead of falling back",
    async () => {
      const report = newReport();
      const { defaultToolRegistryConfig } = await import(
        "../../../src/backend/core/tools/ToolRegistry"
      );

      const failure = capture(() => defaultToolRegistryConfig());

      report.assertToBeDefined(failure, "core env threw");
      report.assertToBe(400, failure?.code, "core env error status");
      report.assertToContain(
        String(failure?.stack ?? ""),
        "[ConfigurationError]",
        "core env error name"
      );
      report.assertToContain(
        String(failure?.stack ?? ""),
        "bogus",
        "core env error names the value"
      );

      await submitReport(reporter, report, { status: 200, data: { failure } });
    }
  );
});
