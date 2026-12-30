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
import { postJson, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  GENUI_PLUGIN,
  libMockLlm,
  libSessions,
  libSessionsApi,
} from "./genui-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-genui-fence-feedback-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

const invalidFence = (body: string, label = "decaf-ui") =>
  `Here is the UI:\n\n\`\`\`${label}\n${body}\n\`\`\`\n`;

describe("harness server integration: genui turn-boundary fence feedback loop", () => {
  const reporter = installReporter("integration-server-genui-fence-feedback");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let sessionId = "";

  async function send(content: string): Promise<void> {
    const response = await postJson(`${baseUrl}/sessions/${sessionId}/messages`, { content });
    if (response.status >= 400) throw new Error(`send failed: ${response.status}`);
    const api = await libSessionsApi();
    await api.whenIdle(sessionId);
    const failure = api.failureOf(sessionId);
    if (failure) throw new Error(`turn failed: ${failure}`);
  }

  async function history(): Promise<Array<Record<string, any>>> {
    const sessions = await libSessions();
    return sessions.history(sessionId);
  }

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2028-genui-fence-feedback" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [GENUI_PLUGIN],
    });
    baseUrl = serverUrl(server);
    const created = await postJson<Record<string, any>>(`${baseUrl}/sessions`, {
      title: "genui fence feedback session",
    });
    sessionId = String(created.body.sessionId);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - an unrenderable final fence queues one correction turn and records the repair event",
    async () => {
      const report = newReport();
      const llm = await libMockLlm();

      llm.enqueue({ text: invalidFence("not json alpha"), finishReason: "stop" });
      llm.enqueue({ text: invalidFence("not json beta", "dsh-ui"), finishReason: "stop" });
      llm.enqueue({ text: invalidFence("not json gamma"), finishReason: "stop" });
      await send("render the first UI");

      const events = await history();
      const repairs = events.filter((event) => event.type === "genui/fence-repair");
      const corrections = events.filter(
        (event) =>
          event.type === "user/message" &&
          String(event.payload?.content ?? "").startsWith("[genui-fence-repair #")
      );
      const assistantMessages = events.filter((event) => event.type === "assistant/message");

      report.assertToBe(2, repairs.length, "exactly two corrections in one repair sequence");
      report.assertToBe(2, corrections.length, "exactly two correction turns queued");
      report.assertToBe(3, assistantMessages.length, "initial turn plus two correction turns ran");
      report.assertToBe(
        "plugin:@decaf-ts/harness-genui",
        repairs[0]?.payload?.source,
        "repair event provenance"
      );
      report.assertToBe(
        true,
        Array.isArray(repairs[0]?.payload?.fingerprints) && repairs[0].payload.fingerprints.length === 1,
        "repair event carries one fence fingerprint"
      );
      report.assertToContain(
        String(corrections[0]?.payload?.content ?? ""),
        "status=render_failed",
        "correction text carries the failure protocol"
      );
      report.assertToContain(
        String(corrections[0]?.payload?.content ?? ""),
        "repeat_rendered_content=false",
        "correction forbids repeating rendered content"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          repairs: repairs.map((event) => event.payload),
          corrections: corrections.length,
          assistantMessages: assistantMessages.length,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the correction cap holds at two and a failure-free turn produces no correction",
    async () => {
      const report = newReport();
      const llm = await libMockLlm();

      llm.enqueue({ text: "No UI here, just prose.", finishReason: "stop" });
      await send("plain reply please");

      const events = await history();
      report.assertToBe(
        2,
        events.filter((event) => event.type === "genui/fence-repair").length,
        "failure-free turn adds no repair event"
      );
      report.assertToBe(
        2,
        events.filter(
          (event) =>
            event.type === "user/message" &&
            String(event.payload?.content ?? "").startsWith("[genui-fence-repair #")
        ).length,
        "failure-free turn adds no correction turn"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { eventTypes: events.map((event) => event.type) },
      });
    }
  );
});
