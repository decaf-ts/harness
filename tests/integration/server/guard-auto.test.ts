import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  toolCall,
} from "../../unit/core/tools/support";
import { bootHarness, toolsOf } from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

delete process.env.HARNESS__GUARD__MODE;
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-guard-auto-workspace-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: HARNESS__GUARD=auto opts in", () => {
  const reporter = installReporter("integration-server-guard-auto");
  let server: Awaited<ReturnType<typeof bootHarness>>;

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1830-guard-auto" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - HARNESS__GUARD=auto allows an approval-requiring shell call to run",
    async () => {
      const report = newReport();
      const registry = toolsOf() as unknown as ToolRegistry;
      const settings = registry.settings();

      report.assertToBe("auto", settings.guardMode, "explicit auto guard mode");

      const session = await server.sessions.createSession({
        title: "guard auto allow",
      });
      const [result] = await registry.execute(session.sessionId, [
        toolCall("call-shell-allowed", "shell", {
          argv: [
            "node",
            "-e",
            "process.stdout.write('guard-auto-ran')",
          ],
        }),
      ]);

      report.assertToBe(false, result.isError, "allowed result isError");
      report.assertToContain(
        result.content,
        "guard-auto-ran",
        "shell body output"
      );
      report.assertToContain(result.content, "exit code: 0", "shell exit code");

      const history = await server.sessions.history(session.sessionId);
      const toolResults = history.filter((event) => event.type === "tool/result");
      report.assertToBe(1, toolResults.length, "persisted tool/result count");
      const payload = toolResults[0].payload as Record<string, any>;
      report.assertToBe(false, payload.result?.isError, "persisted isError");

      await submitReport(reporter, report, {
        status: 200,
        data: { settings, result },
      });
    }
  );
});
