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
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";
const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-terminal-interaction-read-")
);

delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: GET /terminal/interactions/:id", () => {
  const reporter = installReporter("integration-server-terminal-interaction-read");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1954-terminal-interaction-read" },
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
    "STEP 1 - a pending row is readable by id, unknown ids map to 404, and settled rows stay readable",
    async () => {
      const report = newReport();

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "interaction read" }
      );
      report.assertToBe(201, created.status, "session created");
      const sessionId = created.body.sessionId as string;

      const interactions = await libService<{
        create(input: Record<string, unknown>): Promise<Record<string, any>>;
      }>("harness-terminal-interactions");
      await interactions.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "Read the interaction?" }] },
      });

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

      const pendingRead = await request<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interactionId}`
      );
      report.assertToBe(200, pendingRead.status, "pending read status");
      report.assertToBe(
        interactionId,
        pendingRead.body.id,
        "pending read returns the requested id"
      );
      report.assertToBe("question", pendingRead.body.kind, "pending read kind");
      report.assertToBe(
        "pending",
        pendingRead.body.status,
        "pending read status field"
      );
      report.assertToBe(sessionId, pendingRead.body.sessionId, "pending read session");
      report.assertToBe(
        1,
        pendingRead.body.payload?.questions?.length,
        "pending read payload questions"
      );

      const unknownRead = await request<Record<string, any>>(
        `${baseUrl}/terminal/interactions/does-not-exist`
      );
      report.assertToBe(404, unknownRead.status, "unknown id maps to 404");

      const answered = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interactionId}/answer`,
        { answer: { answers: [{ selected: ["yes"] }] } }
      );
      report.assertToBe(201, answered.status, "answer status");
      report.assertToBe("answered", answered.body.status, "row answered");

      const answeredRead = await request<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interactionId}`
      );
      report.assertToBe(200, answeredRead.status, "answered read status");
      report.assertToBe(
        "answered",
        answeredRead.body.status,
        "answered row stays readable with its settled status"
      );
      report.assertToBeDefined(answeredRead.body.answer, "answered read answer");

      await interactions.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "Cancel the interaction?" }] },
      });
      const secondRows = await waitFor(
        async () =>
          (
            await request<Array<Record<string, any>>>(
              `${baseUrl}/terminal/interactions?sessionId=${sessionId}`
            )
          ).body,
        (body) => Array.isArray(body) && body[0]?.id !== interactionId
      );
      const cancelledId = secondRows[0].id as string;
      report.assertToBeDefined(cancelledId, "second interaction id");

      const cancelled = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${cancelledId}/cancel`,
        { reason: "cancelled by the read test" }
      );
      report.assertToBe(201, cancelled.status, "cancel status");
      report.assertToBe("cancelled", cancelled.body.status, "row cancelled");

      const cancelledRead = await request<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${cancelledId}`
      );
      report.assertToBe(200, cancelledRead.status, "cancelled read status");
      report.assertToBe(
        "cancelled",
        cancelledRead.body.status,
        "cancelled row stays readable with its settled status"
      );
      report.assertToBe(
        "cancelled by the read test",
        cancelledRead.body.reason,
        "cancelled read reason"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          sessionId,
          interactionId,
          pending: pendingRead.body,
          unknown: { status: unknownRead.status, body: unknownRead.body },
          answered: answeredRead.body,
          cancelledId,
          cancelled: cancelledRead.body,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - an old terminal/question row with no live waiter is read and settled through the API",
    async () => {
      const report = newReport();
      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "old terminal question" }
      );
      report.assertToBe(201, created.status, "session created");
      const sessionId = created.body.sessionId as string;

      const interactions = await libService<{
        create(input: Record<string, unknown>): Promise<Record<string, any>>;
        pending?: Map<string, unknown>;
      }>("harness-terminal-interactions");
      const row = await interactions.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ question: "Old stored question?" }] },
      });
      // Simulate a row persisted before this server process opened it.
      interactions.pending?.clear();

      const read = await request<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${row.id}`
      );
      report.assertToBe(200, read.status, "old row readable by id");
      report.assertToBe("question", read.body.kind, "old row kind");
      report.assertToBe("pending", read.body.status, "old row pending");
      report.assertToBe(sessionId, read.body.sessionId, "old row session");

      const answered = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${row.id}/answer`,
        { answer: { answers: [{ selected: [], custom: "old answer" }] } }
      );
      report.assertToBe(201, answered.status, "old row answer status");
      report.assertToBe("answered", answered.body.status, "old row settled");

      const settled = await request<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${row.id}`
      );
      report.assertToBe(200, settled.status, "settled old row readable");
      report.assertToBe("answered", settled.body.status, "settled old row status");

      await submitReport(reporter, report, {
        status: 200,
        data: { row, answered: answered.body, settled: settled.body },
      });
    }
  );
});
