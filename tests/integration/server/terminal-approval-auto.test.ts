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
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-terminal-approval-auto-"));

delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: HARNESS__GUARD=auto bypasses interactive approval", () => {
  const reporter = installReporter("integration-server-terminal-approval-auto");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let registry: LibToolRegistry;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1904-terminal-approval-auto" },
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
  });

  void itReportsOnFailure(
    "STEP 1 - auto allows an approval-requiring tool without creating an interaction",
    async () => {
      const report = newReport();
      let calls = 0;
      registry.register({
        name: "probe_auto_tool",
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
          return { content: "auto-ran" };
        },
      });

      const session = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "approval auto" }
      );
      report.assertToBe(201, session.status, "session created");
      const sessionId = session.body.sessionId as string;

      const [result] = await registry.execute(sessionId, [
        { id: "auto-call", name: "probe_auto_tool", args: {} },
      ]);

      report.assertToBe(false, result.isError, "auto result isError");
      report.assertToContain(result.content, "auto-ran", "tool body ran");
      report.assertToBe(1, calls, "tool body ran exactly once");

      const pending = await request<Array<Record<string, any>>>(
        `${baseUrl}/terminal/interactions?sessionId=${sessionId}`
      );
      report.assertToBe(200, pending.status, "pending status");
      report.assertToEqual([], pending.body, "no interaction created");

      const events = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${sessionId}/events`
      );
      const types = events.body.map((event) => event.type);
      report.assertToBe(
        false,
        types.includes("terminal/approval"),
        "no terminal/approval event"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { result, pending: pending.body, types },
      });
    }
  );
});
