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
  waitFor,
} from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";

const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-terminal-approval-"));

delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

jest.setTimeout(45000);

interface ProbeTool {
  name: string;
  description: string;
  parameters: Record<string, any>;
  requiresApproval: boolean;
  calls: number;
  definition(): Record<string, any>;
  execute(args: Record<string, any>): Promise<{ content: string }>;
}

function probeTool(name = "probe_approval_tool"): ProbeTool {
  return {
    name,
    description: "Requires interactive approval",
    parameters: { type: "object", additionalProperties: true },
    requiresApproval: true,
    calls: 0,
    definition() {
      return {
        name: this.name,
        description: this.description,
        parameters: this.parameters,
        requiresApproval: true,
      };
    },
    async execute() {
      this.calls += 1;
      return { content: "probe-ran" };
    },
  };
}

describe("harness server integration: interactive approval through the real guard (ask)", () => {
  const reporter = installReporter("integration-server-terminal-approval");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let registry: LibToolRegistry;
  let probe: ProbeTool;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1904-terminal-approval" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [TERMINAL_PLUGIN],
    });
    baseUrl = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
    probe = probeTool();
    registry.register(probe);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  async function pendingApproval(sessionId: string) {
    const rows = await waitFor(
      async () =>
        (
          await request<Array<Record<string, any>>>(
            `${baseUrl}/terminal/interactions?sessionId=${sessionId}`
          )
        ).body,
      (body) =>
        Array.isArray(body) &&
        body.some((row) => row.kind === "approval"),
      8000
    );
    return rows.find((row) => row.kind === "approval")!;
  }

  void itReportsOnFailure(
    "STEP 1 - an approval-requiring tool parks and runs once the interaction is approved",
    async () => {
      const report = newReport();
      const session = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "approval allow" }
      );
      report.assertToBe(201, session.status, "session created");
      const sessionId = session.body.sessionId as string;

      const executing = registry.execute(sessionId, [
        { id: "approve-call", name: probe.name, args: {} },
      ]);

      const interaction = await pendingApproval(sessionId);
      report.assertToBe("approval", interaction.kind, "approval kind");
      report.assertToBe("pending", interaction.status, "approval pending");
      report.assertToBe(
        probe.name,
        interaction.payload?.toolName,
        "approval names the tool"
      );

      const approved = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interaction.id}/answer`,
        { answer: { approved: true } }
      );
      report.assertToBe(201, approved.status, "approve status");
      report.assertToBe("approved", approved.body.status, "row approved");

      const [result] = await executing;
      report.assertToBe(false, result.isError, "approved tool result");
      report.assertToContain(result.content, "probe-ran", "tool body output");
      report.assertToBe(1, probe.calls, "tool body ran exactly once");

      const events = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${sessionId}/events`
      );
      const types = events.body.map((event) => event.type);
      report.assertToBeGreaterThanOrEqual(
        0,
        types.indexOf("terminal/approval"),
        "terminal/approval persisted"
      );
      report.assertToBeGreaterThanOrEqual(
        0,
        types.indexOf("terminal/decision"),
        "terminal/decision persisted"
      );
      report.assertToBeGreaterThanOrEqual(
        0,
        types.indexOf("tool/result"),
        "tool/result persisted"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { interaction, approved: approved.body, result, types },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - rejecting the interaction denies the tool with APPROVAL_REJECTED and never runs it",
    async () => {
      const report = newReport();
      const session = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "approval reject" }
      );
      report.assertToBe(201, session.status, "session created");
      const sessionId = session.body.sessionId as string;
      const callsBefore = probe.calls;

      const executing = registry.execute(sessionId, [
        { id: "reject-call", name: probe.name, args: {} },
      ]);

      const interaction = await pendingApproval(sessionId);
      report.assertToBe("approval", interaction.kind, "approval kind");

      const rejected = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interaction.id}/answer`,
        { answer: { approved: false }, reason: "operator denied it" }
      );
      report.assertToBe(201, rejected.status, "reject status");
      report.assertToBe("rejected", rejected.body.status, "row rejected");

      const [result] = await executing;
      report.assertToBe(true, result.isError, "rejected result isError");
      report.assertToBe(
        "APPROVAL_REJECTED",
        result.error?.code,
        "rejection code"
      );
      report.assertToContain(result.content, "denied", "denial content");
      report.assertToBe(callsBefore, probe.calls, "tool body never ran");

      await submitReport(reporter, report, {
        status: 200,
        data: { interaction, rejected: rejected.body, result },
      });
    }
  );
});
