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
import { request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import {
  CHAT_SKILL_SOURCE_PANEL,
  FAILING_FIXTURE,
  PLUGIN_FIXTURES_ROOT,
  SIDE_PANEL_SETTINGS_PANEL,
  libEventBus,
  type CatalogBody,
} from "./plugins-v2-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-plugins-v2-failing-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-plugins-v2-failing-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: plugin v2 activation-failure unwind", () => {
  const reporter = installReporter("integration-server-plugins-v2-activation-failure");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2220-plugins-v2-failing" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [FAILING_FIXTURE],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - a v2 definition that registers effects then throws leaves no catalog entry or subscription and reports enabled:false with an error",
    async () => {
      const report = newReport();
      const bus = await libEventBus();

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");
      const failing = plugins.body.find(
        (entry) => entry.name === FAILING_FIXTURE
      );
      report.assertToBeDefined(failing, "failing fixture discovered");
      report.assertToBe(false, failing?.enabled, "failing fixture is disabled");
      report.assertToBeDefined(failing?.error, "failing fixture reports an error");
      report.assertToContain(
        failing?.error,
        "fixture activation failure",
        "error carries the setup failure"
      );

      const catalog = (
        await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
      ).body;
      report.assertToEqual(
        [CHAT_SKILL_SOURCE_PANEL, SIDE_PANEL_SETTINGS_PANEL],
        catalog.panels,
        "no panel leaked after failure; the locked chat and side-panel plugins keep their own"
      );
      report.assertToEqual(
        ["workspaces"],
        catalog.pages.map((page) => page.id),
        "no page leaked after failure; the locked workspaces plugin keeps its own"
      );
      report.assertToEqual([], catalog.flow, "no flow leaked after failure");
      report.assertToBe(
        "number",
        typeof catalog.catalogRevision,
        "catalog revision is still reported"
      );
      report.assertToBe(
        0,
        bus.handlerCount("fixture/failing"),
        "no bus subscription leaked after failure"
      );

      let thrown: unknown;
      try {
        await server.loader.enable(FAILING_FIXTURE);
      } catch (error) {
        thrown = error;
      }
      report.assertToBeDefined(thrown, "explicit enable rejects");
      report.assertToContain(
        String(thrown),
        "fixture activation failure",
        "explicit enable rejection carries the setup failure"
      );

      const afterRetry = (
        await request<CatalogBody>(`${baseUrl}/plugins/ui-contributions`)
      ).body;
      report.assertToEqual(
        [CHAT_SKILL_SOURCE_PANEL, SIDE_PANEL_SETTINGS_PANEL],
        afterRetry.panels,
        "retry failure leaves no catalog entry; the locked chat and side-panel plugins keep their own"
      );
      report.assertToEqual(
        ["workspaces"],
        afterRetry.pages.map((page) => page.id),
        "retry failure leaves no page entry"
      );
      report.assertToBe(
        0,
        bus.handlerCount("fixture/failing"),
        "retry failure leaves no bus subscription"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { failing: failing ?? null, thrown: String(thrown), catalog },
      });
    }
  );
});
