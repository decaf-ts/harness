import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";
const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-terminal-approval-timeout-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.TERMINAL__APPROVAL__TIMEOUT_MS = "80";

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: interactive approval timeout fails closed", () => {
  const reporter = installReporter(
    "integration-server-terminal-approval-timeout"
  );
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let registry: LibToolRegistry;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1904-terminal-approval-timeout" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [TERMINAL_PLUGIN],
    });
    baseUrl = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
  });

  void itReportsOnFailure(
    "STEP 1 - an unanswered approval times out and the tool is denied with APPROVAL_UNAVAILABLE",
    async () => {
      const report = newReport();
      let calls = 0;
      registry.register({
        name: "probe_timeout_tool",
        description: "Requires interactive approval",
        parameters: { type: "object", additionalProperties: true },
        requiresApproval: true,
        definition() {
          return {
            name: "probe",
            description: "Requires interactive approval",
            parameters: this.parameters,
            requiresApproval: true,
          };
        },
        async execute() {
          calls += 1;
          return { content: "must-not-run" };
        },
      });

      const session = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "approval timeout" }
      );
      report.assertToBe(201, session.status, "session created");
      const sessionId = session.body.sessionId as string;

      const [result] = await registry.execute(sessionId, [
        { id: "timeout-call", name: "probe_timeout_tool", args: {} },
      ]);

      report.assertToBe(true, result.isError, "timed out result isError");
      report.assertToBe(
        "APPROVAL_UNAVAILABLE",
        result.error?.code,
        "timeout denial code"
      );
      report.assertToBe(0, calls, "tool body never ran");

      const events = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${sessionId}/events`
      );
      const types = events.body.map((event) => event.type);
      report.assertToBeGreaterThanOrEqual(
        0,
        types.indexOf("terminal/approval"),
        "terminal/approval persisted"
      );
      const decision = events.body.find(
        (event) => event.type === "terminal/decision"
      );
      report.assertToBeDefined(decision, "terminal/decision persisted");
      report.assertToBe(
        "cancelled",
        decision?.payload?.interaction?.status,
        "timed-out approval cancelled"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { result, types, decision: decision?.payload ?? {} },
      });
    }
  );
});
