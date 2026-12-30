import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  ReportExpect,
  TestReporter,
  itReportsOnFailure,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import {
  bootHarness,
  postJson,
  request,
  serverUrl,
  sessionsApi,
  type SessionsApiLike,
} from "./server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-turn-cancel-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-turn-cancel-home-"));

process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

function installReporter(suite: string): TestReporter {
  const reporter = new TestReporter(suite);
  setReporter(reporter);
  return reporter;
}

function newReport(): ReportExpect {
  return new ReportExpect();
}

async function submitReport(
  reporter: TestReporter,
  report: ReportExpect,
  response: Record<string, any> = { status: 200, data: {} }
): Promise<void> {
  const rendered = report.getReport();
  try {
    await reportObjects(reporter, report, response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}\n${rendered}`, { cause: error });
  }
}

function mockLlm(): MockLlmService {
  const selector = Service.get("harness-llm") as LlmSelector;
  return selector.providerService as MockLlmService;
}

describe("session turn cancel HTTP route over a RAM adapter", () => {
  const reporter = installReporter("integration-session-turn-cancel");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let api: SessionsApiLike;

  beforeAll(async () => {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `harness-turn-cancel-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
    api = await sessionsApi(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  async function createSession(title: string): Promise<string> {
    const created = await postJson<Record<string, any>>(`${baseUrl}/sessions`, {
      title,
    });
    if (created.status !== 201) {
      throw new Error(`create session failed: ${created.status}`);
    }
    return String(created.body.sessionId);
  }

  async function eventsOf(sessionId: string): Promise<Array<Record<string, any>>> {
    const response = await request<Array<Record<string, any>>>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`
    );
    if (response.status !== 200) {
      throw new Error(`events read failed: ${response.status}`);
    }
    return response.body;
  }

  void itReportsOnFailure(
    "POST /sessions/:id/turns/current/cancel aborts a running turn and returns cancelled true",
    async () => {
      const report = newReport();
      const sessionId = await createSession("cancel running turn");
      const llm = mockLlm();
      llm.enqueue({
        text: "slow reply that must never land",
        finishReason: "stop",
        delayMs: 10000,
      });
      const sent = await postJson(
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/messages`,
        { content: "cancel me" }
      );
      report.assertToBe(201, sent.status, "message enqueue status");
      await waitFor(
        async () => llm.pendingResponses,
        (pending) => pending === 0,
        8000,
        20
      );

      const cancelled = await postJson<Record<string, any>>(
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/turns/current/cancel`,
        { reason: "test stop" }
      );
      report.assertToBe(201, cancelled.status, "cancel response status");
      report.assertToEqual(
        { sessionId, cancelled: true },
        cancelled.body,
        "cancel response body"
      );

      await api.whenIdle(sessionId);
      report.assertToBe(
        undefined,
        api.failureOf(sessionId),
        "cancelled turn records no failure"
      );

      const events = await eventsOf(sessionId);
      const types = events.map((event) => event.type);
      const turnEnds = events.filter((event) => event.type === "turn/end");
      report.assertToBe(1, turnEnds.length, "one durable turn/end");
      report.assertToBe("cancelled", turnEnds[0]?.payload.status, "turn/end status");
      report.assertToBe(
        "aborted",
        turnEnds[0]?.payload.finishReason,
        "turn/end finishReason"
      );
      const stepEnds = events.filter((event) => event.type === "step/end");
      report.assertToBe(
        true,
        stepEnds.length > 0 &&
          stepEnds.every((event) => event.payload?.cancelled === true),
        "every step/end is cancelled"
      );
      report.assertToBe(
        false,
        types.includes("assistant/message"),
        "no assistant/message after the cancel"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          cancel: cancelled.body,
          types,
          turnEnd: turnEnds[0]?.payload ?? null,
        },
      });
    }
  );

  void itReportsOnFailure(
    "cancel with a message id stops only the turn of that message",
    async () => {
      const report = newReport();
      const sessionId = await createSession("cancel own message");
      const url = `${baseUrl}/sessions/${encodeURIComponent(sessionId)}`;
      const llm = mockLlm();
      const send = async (content: string): Promise<string> =>
        String(
          (await postJson<Record<string, any>>(`${url}/messages`, { content }))
            .body.messageId
        );
      const cancel = async (messageId: string): Promise<boolean> =>
        (
          await postJson<Record<string, any>>(`${url}/turns/current/cancel`, {
            messageId,
          })
        ).body.cancelled;
      const started = async (): Promise<string[]> =>
        (await eventsOf(sessionId))
          .filter((event) => event.type === "user/message")
          .map((event) => String(event.payload?.id));
      const turned = async (): Promise<string[]> =>
        (await eventsOf(sessionId))
          .filter((event) => event.type === "turn/start")
          .map((event) => String(event.payload?.inputId));

      llm.enqueue({ text: "first", finishReason: "stop", delayMs: 10000 });
      const first = await send("first tab");
      await waitFor(
        async () => llm.pendingResponses,
        (pending) => pending === 0,
        10000
      );
      const queued = await send("second tab");
      report.assertToBe(true, await cancel(queued), "queued message leaves the queue");
      report.assertToBe(false, await cancel(queued), "it cannot leave twice");
      report.assertToBe(false, await cancel("user-unknown"), "unknown id");

      llm.enqueue({ text: "third", finishReason: "stop", delayMs: 500 });
      const third = await send("third tab");
      report.assertToBe(true, await cancel(first), "running turn of the message");
      await waitFor(
        async () => (await turned()).length,
        (count) => count === 2,
        10000
      );
      report.assertToBe(false, await cancel(first), "a finished id stops nothing");
      await api.whenIdle(sessionId);

      const ids = await started();
      report.assertToBe(`${first},${queued},${third}`, ids.join(), "every message is stored once, in send order");
      const turnInputs = await turned();
      report.assertToBe(`${first},${third}`, turnInputs.join(), "the stopped waiting message never ran");
      const ends = (await eventsOf(sessionId)).filter(
        (event) => event.type === "turn/end"
      );
      report.assertToBe(
        "done",
        ends[ends.length - 1]?.payload?.status,
        "the other tab's turn survived"
      );
      await submitReport(reporter, report, { status: 200, data: { ids } });
    }
  );

  void itReportsOnFailure(
    "POST /sessions/:id/turns/current/cancel returns 404 for an unknown session",
    async () => {
      const report = newReport();
      const unknownId = `missing-${randomUUID()}`;
      const response = await postJson<Record<string, any>>(
        `${baseUrl}/sessions/${encodeURIComponent(unknownId)}/turns/current/cancel`,
        { reason: "no such session" }
      );
      report.assertToBe(404, response.status, "unknown session status");

      const listed = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions`
      );
      report.assertToBe(
        false,
        listed.body.some((session) => session.sessionId === unknownId),
        "unknown session persisted nothing"
      );

      await submitReport(reporter, report, {
        status: 404,
        data: { body: response.body },
      });
    }
  );

  void itReportsOnFailure(
    "POST /sessions/:id/turns/current/cancel returns cancelled false on an idle session without a duplicate turn/end",
    async () => {
      const report = newReport();
      const sessionId = await createSession("idle cancel turn");
      const sent = await postJson(
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/messages`,
        { content: "idle reply" }
      );
      report.assertToBe(201, sent.status, "message enqueue status");
      await api.whenIdle(sessionId);
      const before = await eventsOf(sessionId);
      const beforeTurnEnds = before.filter((event) => event.type === "turn/end");
      report.assertToBe(1, beforeTurnEnds.length, "completed turn/end count");

      const cancelled = await postJson<Record<string, any>>(
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/turns/current/cancel`,
        {}
      );
      report.assertToBe(201, cancelled.status, "idle cancel status");
      report.assertToEqual(
        { sessionId, cancelled: false },
        cancelled.body,
        "idle cancel body"
      );

      const after = await eventsOf(sessionId);
      report.assertToBe(
        beforeTurnEnds.length,
        after.filter((event) => event.type === "turn/end").length,
        "no duplicate turn/end"
      );
      report.assertToBe(before.length, after.length, "idle cancel appends nothing");

      const freshId = await createSession("fresh idle session");
      const freshCancel = await postJson<Record<string, any>>(
        `${baseUrl}/sessions/${encodeURIComponent(freshId)}/turns/current/cancel`
      );
      report.assertToBe(201, freshCancel.status, "fresh idle cancel status");
      report.assertToEqual(
        { sessionId: freshId, cancelled: false },
        freshCancel.body,
        "fresh idle cancel body"
      );
      report.assertToBe(0, (await eventsOf(freshId)).length, "fresh idle log empty");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          beforeTurnEnds: beforeTurnEnds.length,
          cancel: cancelled.body,
          freshCancel: freshCancel.body,
        },
      });
    }
  );
});
