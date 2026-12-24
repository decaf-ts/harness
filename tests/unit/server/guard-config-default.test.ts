import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import { describe } from "vitest";

delete process.env.HARNESS__GUARD;
delete process.env.HARNESS__GUARD__MODE;

describe("guard configuration: fail-closed default", () => {
  const reporter = installReporter("unit-guard-config-default");

  void itReportsOnFailure(
    "STEP 1 - no override resolves to ask for both the core tool env and the live server env",
    async () => {
      const report = newReport();
      const { defaultToolRegistryConfig } = await import(
        "../../../src/backend/core/tools/ToolRegistry"
      );
      const core = defaultToolRegistryConfig();
      report.assertToBe("ask", core.guardMode, "core default guard mode");

      const { resolveToolGuardMode } = await import("../../../src/backend/core/config");
      const server = resolveToolGuardMode();
      report.assertToBe("ask", server, "server default guard mode");

      await submitReport(reporter, report, {
        status: 200,
        data: { core, server },
      });
    }
  );
});
