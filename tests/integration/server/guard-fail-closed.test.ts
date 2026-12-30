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

delete process.env.HARNESS__GUARD;
delete process.env.HARNESS__GUARD__MODE;

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-guard-ask-workspace-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: guard fails closed by default", () => {
  const reporter = installReporter("integration-server-guard-fail-closed");
  let server: Awaited<ReturnType<typeof bootHarness>>;

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1830-guard-ask" },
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
    "STEP 1 - with no guard override the live server runs ask and denies shell with APPROVAL_UNAVAILABLE",
    async () => {
      const report = newReport();
      const registry = toolsOf() as unknown as ToolRegistry;
      const settings = registry.settings();

      report.assertToBe("ask", settings.guardMode, "default live guard mode");

      const session = await server.sessions.createSession({
        title: "guard default deny",
      });
      const [result] = await registry.execute(session.sessionId, [
        toolCall("call-shell-denied", "shell", {
          argv: [
            "node",
            "-e",
            "process.stdout.write('must-not-run')",
          ],
        }),
      ]);

      report.assertToBe(true, result.isError, "denied result isError");
      report.assertToBe("ApprovalError", result.error?.name, "denial error name");
      report.assertToBe(
        "APPROVAL_UNAVAILABLE",
        result.error?.code,
        "denial error code"
      );
      report.assertToContain(
        result.content,
        "was denied",
        "denial content"
      );
      report.assertToBe(
        false,
        result.content.includes("must-not-run"),
        "shell body did not run"
      );

      const history = await server.sessions.history(session.sessionId);
      const toolResults = history.filter((event) => event.type === "tool/result");
      report.assertToBe(1, toolResults.length, "persisted tool/result count");
      const payload = toolResults[0].payload as Record<string, any>;
      report.assertToBe(true, payload.result?.isError, "persisted isError");
      report.assertToBe(
        "APPROVAL_UNAVAILABLE",
        payload.result?.error?.code,
        "persisted error code"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { settings, result, history },
      });
    }
  );
});
