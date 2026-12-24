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
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";
const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-terminal-inactive-")
);

delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: terminal plugin stays disabled when not allowlisted", () => {
  const reporter = installReporter("integration-server-terminal-inactive");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1904-terminal-inactive" },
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
    "STEP 1 - the discovered plugin is listed but inactive, and its tool/model/controller are absent",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      report.assertToBe(
        true,
        discovered.some((entry) => entry.name === TERMINAL_PLUGIN),
        "terminal plugin discovered"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === TERMINAL_PLUGIN
      );
      report.assertToBe(false, status?.enabled, "loader keeps it disabled");

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");
      const listed = plugins.body.find(
        (entry) => entry.name === TERMINAL_PLUGIN
      );
      report.assertToBeDefined(listed, "plugin listed");
      report.assertToBe(false, listed?.enabled, "GET /plugins shows disabled");

      const registry = await libService<LibToolRegistry>("harness-tools");
      report.assertToBeDefined(
        registry.get("ask_user"),
        "core ask_user tool stays with the terminal plugin off"
      );
      report.assertToBe(
        registry.get("ask_user"),
        registry.get("ask_user_question"),
        "ask_user_question resolves to the core tool"
      );
      const questionsMissing = await libService<Record<string, any>>(
        "harness-terminal-questions"
      ).then(
        () => false,
        () => true
      );
      report.assertToBe(
        true,
        questionsMissing,
        "terminal questions service absent"
      );

      const surface = await request<Record<string, any>>(
        `${baseUrl}/terminal/interactions`
      );
      report.assertToBe(404, surface.status, "controller route absent");

      const modelRoute = await postJson<Record<string, any>>(
        `${baseUrl}/harness-terminal-interactions`,
        {
          id: "inactive-interaction",
          sessionId: "inactive-session",
          kind: "question",
          status: "pending",
          payload: {},
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }
      );
      report.assertToBe(404, modelRoute.status, "model route absent");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          status,
          listed,
          surface: surface.body,
          modelRoute: modelRoute.body,
        },
      });
    }
  );
});
