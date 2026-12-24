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
  waitFor,
} from "../../unit/core/tools/support";
import {
  openSseStream,
  postJson,
  request,
  serverUrl,
  waitForSseFrame,
} from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-terminal-question-"));

delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: ask_user_question end-to-end", () => {
  const reporter = installReporter("integration-server-terminal-question");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let registry: LibToolRegistry;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1904-terminal-question" },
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
    "STEP 1 - the tool parks, the HTTP answer resolves it, and the question/answer pair is durable and live",
    async () => {
      const report = newReport();

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "ask_user_question e2e" }
      );
      report.assertToBe(201, created.status, "session created");
      const sessionId = created.body.sessionId as string;

      const stream = await openSseStream(
        `${baseUrl}/sse/events/stream?sessionId=${sessionId}`
      );
      try {
        report.assertToBe(200, stream.response.status, "sse status");
        await sleep(50);

        const executing = registry.execute(sessionId, [
          {
            id: "ask-call-1",
            name: "ask_user_question",
            args: {
              questions: [
                {
                  question: "Which colour?",
                  options: [{ label: "red" }, { label: "blue" }],
                },
                { question: "Any notes?", header: "Notes" },
              ],
            },
          },
        ]);

        const rows = await waitFor(
          async () =>
            (
              await request<Array<Record<string, any>>>(
                `${baseUrl}/terminal/interactions?sessionId=${sessionId}`
              )
            ).body,
          (body) => Array.isArray(body) && body.length === 1
        );
        report.assertToBe(1, rows.length, "one pending interaction");
        const interaction = rows[0];
        report.assertToBe("question", interaction.kind, "interaction kind");
        report.assertToBe("pending", interaction.status, "interaction pending");
        report.assertToBe(
          2,
          interaction.payload?.questions?.length,
          "both questions carried"
        );

        const answered = await postJson<Record<string, any>>(
          `${baseUrl}/terminal/interactions/${interaction.id}/answer`,
          {
            answer: {
              answers: [
                { selected: ["blue"] },
                { selected: [], custom: "shipped" },
              ],
            },
          }
        );
        report.assertToBe(201, answered.status, "answer status");
        report.assertToBe("answered", answered.body.status, "answer settled");

        const [result] = await executing;
        report.assertToBe(false, result.isError, "tool result isError");
        const payload = JSON.parse(result.content);
        report.assertToBe(
          JSON.stringify([
            { selected: ["blue"] },
            { selected: [], custom: "shipped" },
          ]),
          JSON.stringify(payload.answers),
          "ordered answers returned to the model"
        );

        const events = await request<Array<Record<string, any>>>(
          `${baseUrl}/sessions/${sessionId}/events`
        );
        report.assertToBe(200, events.status, "session events status");
        const types = events.body.map((event) => event.type);
        report.assertToBeGreaterThanOrEqual(
          0,
          types.indexOf("terminal/question"),
          "terminal/question persisted"
        );
        report.assertToBeGreaterThanOrEqual(
          0,
          types.indexOf("terminal/answer"),
          "terminal/answer persisted"
        );
        report.assertToBeGreaterThanOrEqual(
          0,
          types.indexOf("tool/result"),
          "tool/result persisted"
        );
        report.assertToBe(
          true,
          types.indexOf("terminal/question") <
            types.indexOf("terminal/answer"),
          "question precedes answer"
        );

        const liveQuestion = await waitForSseFrame(
          stream.frames,
          (frame) =>
            frame.event === "session/event" &&
            frame.data?.type === "terminal/question" &&
            frame.data?.sessionId === sessionId
        );
        report.assertToBe(
          "terminal/question",
          liveQuestion.data?.type,
          "live terminal/question frame"
        );

        const liveAnswer = await waitForSseFrame(
          stream.frames,
          (frame) =>
            frame.event === "session/event" &&
            frame.data?.type === "terminal/answer" &&
            frame.data?.sessionId === sessionId
        );
        report.assertToBe(
          "terminal/answer",
          liveAnswer.data?.type,
          "live terminal/answer frame"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: {
            interaction,
            answered: answered.body,
            result,
            types,
            liveFrames: stream.frames.map((frame) => frame.event),
          },
        });
      } finally {
        await stream.close();
      }
    }
  );
});
