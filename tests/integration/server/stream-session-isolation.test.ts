import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
} from "../../unit/core/tools/support";
import {
  assistantText,
  bootHarness,
  openSseStream,
  postJson,
  request,
  serverUrl,
  sessionsApi,
  waitForSseFrame,
  type SessionsApiLike,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-sse-isolation-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: SSE session isolation (F1)", () => {
  const reporter = installReporter("integration-server-sse-session-isolation");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let api: SessionsApiLike;

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-2278-sse-isolation" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    api = await sessionsApi(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - a stream opened for session A carries only A frames while B runs concurrently",
    async () => {
      const report = newReport();
      const sessionA = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "isolation A" }
      );
      const sessionB = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "isolation B" }
      );
      const idA = sessionA.body.sessionId as string;
      const idB = sessionB.body.sessionId as string;
      report.assertToBeDefined(idA, "session A id");
      report.assertToBeDefined(idB, "session B id");

      const stream = await openSseStream(
        `${baseUrl}/sse/events/stream?sessionId=${idA}`
      );
      try {
        report.assertToBe(200, stream.response.status, "A stream status");
        await sleep(50);

        await postJson(`${baseUrl}/sessions/${idA}/messages`, {
          content: "session A message",
        });
        await api.whenIdle(idA);
        const assistantA = await waitForSseFrame(
          stream.frames,
          (frame) =>
            frame.event === "assistant/message" && frame.data?.sessionId === idA
        );
        report.assertToContain(
          assistantText(assistantA.data ?? {}),
          "Mock response: session A message",
          "A stream carries the A assistant reply"
        );

        await postJson(`${baseUrl}/sessions/${idB}/messages`, {
          content: "session B message",
        });
        await api.whenIdle(idB);
        await request<Array<Record<string, any>>>(
          `${baseUrl}/sessions/${idB}/events`
        );
        await sleep(150);

        const bFrames = stream.frames.filter(
          (frame) => frame.data?.sessionId === idB
        );
        report.assertToBe(0, bFrames.length, "no B frames leak into the A stream");

        const foreignFrames = stream.frames.filter(
          (frame) =>
            frame.data?.sessionId !== undefined &&
            frame.data.sessionId !== idA
        );
        report.assertToBe(
          0,
          foreignFrames.length,
          "every identified frame belongs to session A"
        );

        const aFrames = stream.frames.filter(
          (frame) => frame.data?.sessionId === idA
        );
        report.assertToBeGreaterThan(
          0,
          aFrames.length,
          "A frames are present on the A stream"
        );

        const leakedContent = stream.frames.filter((frame) =>
          JSON.stringify(frame.data ?? {}).includes("session B message")
        );
        report.assertToBe(
          0,
          leakedContent.length,
          "B message content never reaches the A stream"
        );

        report.assertToBe(
          true,
          stream.frames.some(
            (frame) =>
              frame.event === "user/message" && frame.data?.sessionId === idA
          ),
          "A live user frame observed"
        );
        report.assertToBe(
          true,
          stream.frames.some(
            (frame) =>
              frame.event === "assistant/message" &&
              frame.data?.sessionId === idA
          ),
          "A live assistant frame observed"
        );
      } finally {
        await stream.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: {
          sessionA: idA,
          sessionB: idB,
          frames: stream.frames.map((frame) => ({
            event: frame.event,
            sessionId: frame.data?.sessionId,
          })),
        },
      });
    }
  );
});
