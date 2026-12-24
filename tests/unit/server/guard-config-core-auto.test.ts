import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  ProbeTool,
  submitReport,
  toolCall,
} from "../core/tools/support";
import { describe, vi } from "vitest";

delete process.env.HARNESS__GUARD;
process.env.HARNESS__GUARD__MODE = "auto";

vi.setConfig({ testTimeout: 15000, hookTimeout: 15000 });

describe("guard configuration: core tool env auto opt-in", () => {
  const reporter = installReporter("unit-guard-config-core-auto");

  void itReportsOnFailure(
    "STEP 1 - HARNESS__GUARD__MODE=auto resolves to auto and allows an approval-requiring call",
    async () => {
      const report = newReport();
      const { ToolRegistry, defaultToolRegistryConfig } = await import(
        "../../../src/backend/core/tools/ToolRegistry"
      );
      const { SessionLogService } = await import(
        "../../../src/backend/core/session/SessionLogService"
      );

      const config = defaultToolRegistryConfig();
      report.assertToBe("auto", config.guardMode, "core env auto guard mode");

      const sessions = new SessionLogService();
      await sessions.initialize({
        adapter: "ram",
        alias: `harness-guard-config-${randomUUID()}`,
      });
      const registry = new ToolRegistry();
      registry.configure({
        guardMode: config.guardMode,
        workspaceRoot: process.cwd(),
        approvalHandler: undefined,
        maxConcurrent: 1,
      });
      const tool = new ProbeTool("probe-env-auto", () => "env-auto-ran", {
        requiresApproval: true,
      });
      registry.register(tool);
      const session = await sessions.createSession({ title: "env auto" });

      const [result] = await registry.execute(session.sessionId, [
        toolCall("call-env-auto", "probe-env-auto"),
      ]);

      report.assertToBe(1, tool.calls, "approval-requiring body ran");
      report.assertToBe(false, result.isError, "result isError");
      report.assertToBe("env-auto-ran", result.content, "result content");

      await submitReport(reporter, report, {
        status: 200,
        data: { config, result },
      });
    }
  );
});
