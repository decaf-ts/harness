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
import {
  bootHarness,
  postJson,
  request,
  serverUrl,
  sessionsApi,
  type SessionsApiLike,
} from "./server-support";
import { afterAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-server-workspace-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-server-data-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 40000, hookTimeout: 40000 });

const bootOptions = {
  persistence: { adapter: "fs" as const, root: dataRoot, alias: "saa-1785-fs" },
  port: 0,
  host: "127.0.0.1",
  profile: "base",
  patchPath: false as const,
  pluginRoots: [],
  enabledPlugins: [] as string[],
};

describe("harness server integration: filesystem persistence survives a restart", () => {
  const reporter = installReporter("integration-server-fs-roundtrip");

  afterAll(async () => {
    await removeDir(workspaceRoot);
    await removeDir(dataRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - a session and its events are readable after closing and rebooting on the same fs root",
    async () => {
      const report = newReport();
      let server = await bootHarness(bootOptions);
      let baseUrl = serverUrl(server);
      const api: SessionsApiLike = await sessionsApi(server);

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/sessions`,
        { title: "durable session" }
      );
      report.assertToBe(201, created.status, "create status");
      const sessionId = created.body.sessionId as string;
      const sent = await postJson(
        `${baseUrl}/sessions/${sessionId}/messages`,
        { content: "persist me" }
      );
      report.assertToBe(201, sent.status, "send status");
      await api.whenIdle(sessionId);

      const before = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${sessionId}/events`
      );
      report.assertToBe(200, before.status, "events before restart");
      const beforeTypes = before.body.map((event) => event.type);
      report.assertToContain(beforeTypes, "assistant/message", "assistant persisted");

      await server.close();

      server = await bootHarness(bootOptions);
      baseUrl = serverUrl(server);

      const sessions = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions`
      );
      report.assertToBe(200, sessions.status, "sessions after restart");
      report.assertToBe(
        true,
        sessions.body.some((session) => session.sessionId === sessionId),
        "session survived restart"
      );

      const after = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${sessionId}/events`
      );
      report.assertToBe(200, after.status, "events after restart");
      report.assertToEqual(
        beforeTypes,
        after.body.map((event) => event.type),
        "event sequence preserved"
      );

      await server.close();

      await submitReport(reporter, report, {
        status: 200,
        data: { sessionId, types: beforeTypes },
      });
    }
  );
});
