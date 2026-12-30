import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import { describe } from "vitest";

delete process.env.HARNESS__GUARD__MODE;
process.env.HARNESS__GUARD = "auto";

describe("guard configuration: live server env auto opt-in", () => {
  const reporter = installReporter("unit-guard-config-server-auto");

  void itReportsOnFailure(
    "STEP 1 - HARNESS__GUARD=auto resolves to auto for the live server env",
    async () => {
      const report = newReport();
      const { resolveToolGuardMode } = await import("../../../src/backend/core/config");
      const server = resolveToolGuardMode();

      report.assertToBe("auto", server, "server env auto guard mode");

      await submitReport(reporter, report, { status: 200, data: { server } });
    }
  );
});
