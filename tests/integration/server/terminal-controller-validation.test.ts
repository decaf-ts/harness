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
  type LibQuestionsService,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";
const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-terminal-controller-")
);

delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: /terminal controller validation", () => {
  const reporter = installReporter("integration-server-terminal-controller");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1904-terminal-controller" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [TERMINAL_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - malformed bodies, unknown ids, and cancelled interactions map to 400/404/409",
    async () => {
      const report = newReport();

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "controller validation" }
      );
      report.assertToBe(201, created.status, "session created");
      const sessionId = created.body.sessionId as string;

      const questions = await libService<LibQuestionsService>(
        "harness-terminal-questions"
      );
      const pending = questions
        .ask(sessionId, { questions: [{ question: "Approve the controller?" }] })
        .catch((error: unknown) => ({ answers: [], error }));

      const rows = await waitFor(
        async () =>
          (
            await request<Array<Record<string, any>>>(
              `${baseUrl}/terminal/interactions?sessionId=${sessionId}`
            )
          ).body,
        (body) => Array.isArray(body) && body.length === 1
      );
      const interactionId = rows[0].id as string;
      report.assertToBeDefined(interactionId, "pending interaction id");

      const malformed = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interactionId}/answer`,
        {}
      );
      report.assertToBe(400, malformed.status, "missing answer body is 400");

      const invalidAnswer = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interactionId}/answer`,
        { answer: { answers: "not-an-array" } }
      );
      report.assertToBe(400, invalidAnswer.status, "invalid answer shape is 400");

      const cancelled = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interactionId}/cancel`,
        { reason: "cancelled by the test" }
      );
      report.assertToBe(201, cancelled.status, "cancel status");
      report.assertToBe("cancelled", cancelled.body.status, "row cancelled");

      const answerCancelled = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interactionId}/answer`,
        { answer: { answers: [{ selected: ["too late"] }] } }
      );
      report.assertToBe(
        409,
        answerCancelled.status,
        "answering a cancelled interaction is 409"
      );

      const unknown = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/does-not-exist/answer`,
        { answer: { answers: [{ selected: ["x"] }] } }
      );
      report.assertToBe(404, unknown.status, "unknown interaction is 404");

      const unknownCancel = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/does-not-exist/cancel`,
        { reason: "nope" }
      );
      report.assertToBe(404, unknownCancel.status, "unknown cancel is 404");

      await pending;

      await submitReport(reporter, report, {
        status: 200,
        data: {
          sessionId,
          interactionId,
          malformed: malformed.body,
          invalidAnswer: invalidAnswer.body,
          answerCancelled: answerCancelled.body,
          unknown: unknown.body,
          unknownCancel: unknownCancel.body,
        },
      });
    }
  );
});
