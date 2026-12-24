import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { existsSync, mkdtempSync } from "node:fs";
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
  FIXTURE_PLUGIN,
  PLUGIN_FIXTURES_ROOT,
  bootHarness,
  request,
  serverUrl,
  toolsOf,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-cross-origin-write-")
);
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

const EVIL_ORIGIN = "https://evil.example";

function formRequest(
  url: string,
  body: string
): Promise<{ status: number; body: any; text: string }> {
  return request(url, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: EVIL_ORIGIN,
    },
    body,
  });
}

describe("harness server integration: cross-origin simple writes are rejected before routing", () => {
  const reporter = installReporter("integration-server-cross-origin-write");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let loopbackOrigin = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1855-cross-origin-write" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
    });
    baseUrl = serverUrl(server);
    loopbackOrigin = baseUrl;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - form-encoded skills, messages, and plugin enable writes from a foreign Origin are rejected and persist nothing",
    async () => {
      const report = newReport();

      const created = await request<Record<string, any>>(`${baseUrl}/sessions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: loopbackOrigin,
        },
        body: JSON.stringify({ title: "same-origin session" }),
      });
      report.assertToBe(201, created.status, "same-origin session created");
      const sessionId = created.body.sessionId as string;
      report.assertToBeDefined(sessionId, "session id");

      const beforeEvents = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${sessionId}/events`
      );
      report.assertToBe(200, beforeEvents.status, "events before status");
      const beforeTypes = beforeEvents.body.map((event) => event.type);

      const skillName = "cross-origin-skill";
      const skillWrite = await formRequest(
        `${baseUrl}/skills/${skillName}`,
        `content=${encodeURIComponent(
          "<skill_instructions>cross-origin write</skill_instructions>"
        )}`
      );
      report.assertToBe(403, skillWrite.status, "cross-origin skill write rejected");
      report.assertToContain(
        skillWrite.text,
        "Forbidden Origin header",
        "skill write rejection body"
      );

      const catalog = await request<Array<Record<string, any>>>(
        `${baseUrl}/skills`
      );
      report.assertToBe(200, catalog.status, "skills status");
      report.assertToBe(
        false,
        catalog.body.some((entry) => entry.name === skillName),
        "skill absent from catalog"
      );
      report.assertToBe(
        false,
        existsSync(join(workspaceRoot, ".harness", "skills", skillName, "SKILL.md")),
        "skill absent from disk"
      );

      const messageWrite = await formRequest(
        `${baseUrl}/sessions/${sessionId}/messages`,
        `content=${encodeURIComponent("cross-origin message")}`
      );
      report.assertToBe(
        403,
        messageWrite.status,
        "cross-origin message write rejected"
      );

      await sleep(100);
      const afterEvents = await request<Array<Record<string, any>>>(
        `${baseUrl}/sessions/${sessionId}/events`
      );
      report.assertToBe(200, afterEvents.status, "events after status");
      const afterTypes = afterEvents.body.map((event) => event.type);
      report.assertToBe(
        beforeTypes.length,
        afterTypes.length,
        "no events appended by the rejected message"
      );
      for (const type of ["turn/start", "user/message"]) {
        report.assertToBe(
          beforeTypes.filter((entry) => entry === type).length,
          afterTypes.filter((entry) => entry === type).length,
          `no ${type} appended by the rejected message`
        );
      }

      const enableWrite = await formRequest(
        `${baseUrl}/plugins/${FIXTURE_PLUGIN}/enable`,
        "noop=1"
      );
      report.assertToBe(
        403,
        enableWrite.status,
        "cross-origin plugin enable rejected"
      );
      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      const fixture = plugins.body.find(
        (plugin) => plugin.name === FIXTURE_PLUGIN
      );
      report.assertToBeDefined(fixture, "fixture plugin discovered");
      report.assertToBe(false, fixture?.enabled, "fixture plugin still disabled");
      report.assertToBe(
        undefined,
        toolsOf().get("fixture_echo"),
        "fixture tool still absent"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          sessionId,
          beforeTypes,
          afterTypes,
          fixture: fixture ?? null,
        },
      });
    }
  );
});
