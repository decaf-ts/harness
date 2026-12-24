import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { postJson, putJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  countReferences,
  FILES_PLUGIN,
  libEventBus,
  libSessionsApi,
  messageText,
  type CapturedLlmRequest,
  type LibSessionsApi,
} from "./files-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-files-inactive-"));
writeFileSync(join(workspaceRoot, "README.md"), "inactive workspace", "utf8");

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: files plugin stays inactive when not allowlisted", () => {
  const reporter = installReporter("integration-server-files-inactive");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2011-files-inactive" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - the plugin is discovered but disabled, /files is absent and no request rewrite runs",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      report.assertToBe(
        true,
        discovered.some((entry) => entry.name === FILES_PLUGIN),
        "files plugin discovered"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === FILES_PLUGIN
      );
      report.assertToBe(false, status?.enabled, "loader keeps it disabled");

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "GET /plugins status");
      report.assertToBe(
        false,
        plugins.body.find((entry) => entry.name === FILES_PLUGIN)?.enabled,
        "GET /plugins reports disabled"
      );

      const search = await request<Record<string, any>>(
        `${baseUrl}/files/search`
      );
      report.assertToBe(404, search.status, "GET /files/search absent");

      const settings = await request<Record<string, any>>(
        `${baseUrl}/files/settings`
      );
      report.assertToBe(404, settings.status, "GET /files/settings absent");

      const update = await putJson<Record<string, any>>(
        `${baseUrl}/files/settings`,
        { field: "enabled", value: false }
      );
      report.assertToBe(404, update.status, "PUT /files/settings absent");

      const bus = await libEventBus();
      const captured: CapturedLlmRequest[] = [];
      const dispose = bus.register<CapturedLlmRequest>(
        "agent/request",
        "serial",
        (payload) => {
          captured.push(JSON.parse(JSON.stringify(payload)));
          return payload;
        }
      );

      try {
        const sessionsApi: LibSessionsApi = await libSessionsApi();
        const created = await postJson<Record<string, any>>(
          `${baseUrl}/sessions`,
          { title: "inactive files session" }
        );
        const sessionId = String(created.body.sessionId);
        await postJson(`${baseUrl}/sessions/${sessionId}/messages`, {
          content: "look at @README.md",
        });
        await sessionsApi.whenIdle(sessionId);
        report.assertToBe(1, captured.length, "turn captured");
        const lastUserText = messageText(
          [...(captured[0].messages ?? [])]
            .reverse()
            .find((message) => message.role === "user")
        );
        report.assertToBe(
          0,
          countReferences(lastUserText),
          "inactive plugin injects no reference"
        );
      } finally {
        dispose();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { status, search: search.status, settings: settings.status },
      });
    }
  );
});
