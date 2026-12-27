import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-request-header-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-request-header-home-"));
/** A folder of a project template: its braces are not a variable of the prompt. */
const sourceRoot = "/srv/{{project}}/harness";

process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__SOURCE__ROOT = sourceRoot;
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

describe("session request/header recording over a RAM adapter", () => {
  const reporter = installReporter("integration-session-request-header");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let api: SessionsApiLike;

  beforeAll(async () => {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `harness-request-header-${randomUUID()}`,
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
    delete process.env.HARNESS__SOURCE__ROOT;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  void itReportsOnFailure(
    "GET /sessions/:id/events contains one request/header per provider call with header and snapshot",
    async () => {
      const report = newReport();
      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "request header session" }
      );
      report.assertToBe(201, created.status, "create session status");
      const sessionId = String(created.body.sessionId);
      const sent = await postJson(
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/messages`,
        { content: "record the request header" }
      );
      report.assertToBe(201, sent.status, "send message status");
      await api.whenIdle(sessionId);
      report.assertToBe(undefined, api.failureOf(sessionId), "turn failure");

      const events = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`
      );
      report.assertToBe(200, events.status, "events status");
      const headers = events.body.filter(
        (event) => event.type === "request/header"
      );
      report.assertToBe(1, headers.length, "one request/header per provider call");
      const headerEvent = headers[0];
      report.assertToContain(
        String(headerEvent?.payload?.header?.system ?? ""),
        `Harness source checkout: ${sourceRoot}`,
        "the source folder enters the prompt as it is"
      );
      const assistantIndex = events.body.findIndex(
        (event) => event.type === "assistant/message"
      );
      const headerIndex = events.body.indexOf(headerEvent);
      report.assertToBe(
        true,
        assistantIndex >= 0 && headerIndex < assistantIndex,
        "request/header precedes assistant/message"
      );

      const payload = headerEvent.payload as Record<string, any>;
      report.assertToBe("mock", payload.header?.provider, "header.provider");
      report.assertToBe("mock-model", payload.header?.model, "header.model");
      report.assertToBe(
        true,
        typeof payload.header?.system === "string" &&
          payload.header.system.length > 0,
        "header.system non-empty"
      );
      report.assertToBe(
        true,
        Array.isArray(payload.header?.tools) && payload.header.tools.length > 0,
        "header.tools non-empty"
      );
      for (const tool of payload.header?.tools ?? []) {
        report.assertToBe(true, typeof tool.name === "string", "tool schema name");
        report.assertToBe(
          true,
          typeof tool.description === "string",
          "tool schema description"
        );
        report.assertToBe(
          true,
          tool.parameters !== null && typeof tool.parameters === "object",
          "tool schema parameters"
        );
      }
      report.assertToBe("mock-model", payload.request?.model, "request.model");
      report.assertToBe(
        true,
        typeof payload.request?.system === "string" &&
          payload.request.system.length > 0,
        "request.system non-empty"
      );
      report.assertToBe(
        true,
        Array.isArray(payload.request?.messages) &&
          payload.request.messages.length > 0,
        "request.messages snapshot"
      );
      report.assertToBe(
        true,
        Array.isArray(payload.request?.toolNames) &&
          payload.request.toolNames.length > 0,
        "request.toolNames snapshot"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          types: events.body.map((event) => event.type),
          header: payload.header,
          request: payload.request,
        },
      });
    }
  );
});
