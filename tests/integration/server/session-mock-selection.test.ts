import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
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
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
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

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-mock-sel-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-mock-sel-home-"));
const ENV = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__LLM__MODEL",
  "HARNESS__LLM__BASE_URL",
  "HARNESS__LLM__API_KEY",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
];
const previousEnv = new Map(ENV.map((key) => [key, process.env[key]]));

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("the mock provider never falls back to custom", () => {
  const reporter = new TestReporter("integration-session-mock-selection");
  setReporter(reporter);
  let endpoint: Server;
  let customCalls = 0;
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let api: SessionsApiLike;

  beforeAll(async () => {
    endpoint = createServer((_req, res) => {
      customCalls += 1;
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(
        `data: ${JSON.stringify({ id: "x", model: "real-model", choices: [{ index: 0, delta: { content: "from custom" }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`
      );
    });
    await new Promise<void>((done) => endpoint.listen(0, "127.0.0.1", done));
    Object.assign(process.env, {
      HARNESS__HOME: harnessHome,
      HARNESS__LLM__PROVIDER: "custom",
      HARNESS__LLM__MODEL: "real-model",
      HARNESS__LLM__BASE_URL: `http://127.0.0.1:${(endpoint.address() as AddressInfo).port}`,
      HARNESS__LLM__API_KEY: "fixture",
      HARNESS__GUARD: "auto",
      HARNESS__TOOLS__WORKSPACE_ROOT: workspaceRoot,
    });
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `harness-mock-selection-${randomUUID()}`,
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
    endpoint?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    for (const [key, value] of previousEnv) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const createSession = async (): Promise<string> => {
    const created = await postJson<Record<string, any>>(
      `${baseUrl}/sessions`,
      {}
    );
    return String(created.body.sessionId);
  };

  const turn = async (sessionId: string, selection: object = {}) => {
    const before = customCalls;
    await postJson(`${baseUrl}/sessions/${sessionId}/messages`, {
      content: "hello",
      ...selection,
    });
    await api.whenIdle(sessionId);
    const events = await request<Array<Record<string, any>>>(
      `${baseUrl}/sessions/${sessionId}/events`
    );
    const answer = events.body
      .filter((event) => event.type === "assistant/message")
      .pop();
    return {
      custom: customCalls > before,
      provider: answer?.payload?.provider,
      failure: api.failureOf(sessionId),
    };
  };

  void itReportsOnFailure(
    "a mock selection or a mock default is answered by mock, and leaving mock works",
    async () => {
      const report = new ReportExpect();
      const sessionId = await createSession();
      const picked = await turn(sessionId, {
        provider: "mock",
        model: "mock-model",
      });
      report.assertToBe(undefined, picked.failure, "mock turn failure");
      report.assertToBe(false, picked.custom, "composer mock hits custom");
      report.assertToBe("mock", picked.provider, "composer mock provider");

      const next = await turn(sessionId);
      report.assertToBe(false, next.custom, "mock session hits custom");

      const left = await turn(sessionId, {
        provider: "custom",
        model: "real-model",
      });
      report.assertToBe(true, left.custom, "back to custom");

      Service.get<LlmSelector>("harness-llm").setDefaultSelection({
        provider: "mock",
      });
      const byDefault = await turn(await createSession());
      report.assertToBe(false, byDefault.custom, "default mock hits custom");
      report.assertToBe("mock", byDefault.provider, "default mock provider");

      const rendered = report.getReport();
      try {
        await reportObjects(reporter, report, { status: 200, data: {} });
      } catch (error: unknown) {
        throw new Error(rendered, { cause: error });
      }
    }
  );
});
