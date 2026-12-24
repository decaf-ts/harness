import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  toolCall,
} from "../../unit/core/tools/support";
import {
  bootHarness,
  openSseStream,
  request,
  serverUrl,
  toolsOf,
  waitForSseFrame,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

delete process.env.HARNESS__GUARD__MODE;
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";

const SECRET = `sk-saa-1830-sentinel-${randomUUID()}`;
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-env-scrub-workspace-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__LLM__API_KEY = SECRET;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 40000, hookTimeout: 40000 });

describe("harness server integration: shell environment scrub", () => {
  const reporter = installReporter("integration-server-shell-env-scrub");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1830-env-scrub" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - a configured secret never reaches shell output, the durable event log, or SSE frames while PATH survives",
    async () => {
      const report = newReport();
      const registry = toolsOf() as unknown as ToolRegistry;
      const session = await server.sessions.createSession({
        title: "shell env scrub",
      });
      const stream = await openSseStream(
        `${baseUrl}/sse/events/stream?sessionId=${session.sessionId}`
      );

      try {
        report.assertToBe(200, stream.response.status, "SSE stream status");
        await sleep(100);

        const [result] = await registry.execute(session.sessionId, [
          toolCall("call-env-scrub", "shell", {
            argv: ["node", "-e", "console.log(JSON.stringify(process.env))"],
          }),
        ]);

        report.assertToBe(false, result.isError, "shell isError");
        report.assertToBe(
          false,
          result.content.includes(SECRET),
          "tool result omits the secret value"
        );
        report.assertToBe(
          false,
          result.content.includes("HARNESS__LLM__API_KEY"),
          "tool result omits the secret variable name"
        );
        report.assertToContain(
          result.content,
          '"PATH"',
          "tool result keeps PATH"
        );

        const frame = await waitForSseFrame(
          stream.frames,
          (candidate) =>
            candidate.event === "session/event" &&
            candidate.data?.type === "tool/result"
        );
        const frameText = JSON.stringify(frame.data);
        report.assertToBe(
          false,
          frameText.includes(SECRET),
          "SSE frame omits the secret value"
        );
        const frameContent = String(
          frame.data?.payload?.result?.content ??
            frame.data?.payload?.message?.content ??
            ""
        );
        report.assertToContain(
          frameContent,
          '"PATH"',
          "SSE frame keeps PATH"
        );

        const events = await request<Array<Record<string, any>>>(
          `${baseUrl}/sessions/${session.sessionId}/events`
        );
        report.assertToBe(200, events.status, "events status");
        const eventsText = JSON.stringify(events.body);
        report.assertToBe(
          false,
          eventsText.includes(SECRET),
          "durable event log omits the secret value"
        );
        const toolResults = events.body.filter(
          (event) => event.type === "tool/result"
        );
        report.assertToBe(1, toolResults.length, "durable tool/result count");
        const durablePayload = toolResults[0].payload as Record<string, any>;
        const durableContent = String(
          durablePayload?.result?.content ??
            durablePayload?.message?.content ??
            ""
        );
        report.assertToContain(
          durableContent,
          '"PATH"',
          "durable event keeps PATH"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: {
            content: result.content,
            eventTypes: events.body.map((event) => event.type),
          },
        });
      } finally {
        await stream.close();
      }
    }
  );
});
