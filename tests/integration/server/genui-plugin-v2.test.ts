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
import { GENUI_PLUGIN, type CatalogBody } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-genui-v2-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-genui-v2-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: gen-ui plugin v2 contribution lifecycle", () => {
  const reporter = installReporter("integration-server-genui-plugin-v2");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2249-genui-plugin-v2" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [GENUI_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - the v2 gen-ui plugin activates its bundle, contributes genui.settings, and unwinds both on disable",
    async () => {
      const report = newReport();

      const status = (await server.loader.status()).find(
        (entry) => entry.name === GENUI_PLUGIN
      );
      report.assertToBeDefined(status, "gen-ui plugin discovered");
      report.assertToBe(true, status?.enabled, "gen-ui plugin enabled");
      report.assertToEqual(["genui"], status?.bundles, "gen-ui bundle resolved");
      report.assertToBe(
        undefined,
        status?.error,
        "gen-ui plugin has no error"
      );

      const catalog = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions`
      );
      report.assertToBe(200, catalog.status, "catalog status");
      report.assertToBeGreaterThanOrEqual(
        1,
        catalog.body.catalogRevision,
        "catalog revision is non-zero after activation"
      );
      const panel = catalog.body.panels.find(
        (entry) => entry.id === "genui.settings"
      );
      report.assertToBeDefined(panel, "genui.settings panel in catalog");
      report.assertToBe("genui", panel?.pluginId, "panel plugin id");
      report.assertToBe("sidebar.settings", panel?.slot, "panel slot");
      report.assertToBe("GenuiSettings", panel?.component, "panel component");

      const beforeDisable = catalog.body.catalogRevision;
      await server.loader.disable(GENUI_PLUGIN);

      const after = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions`
      );
      report.assertToBe(200, after.status, "catalog status after disable");
      report.assertToBe(
        false,
        after.body.panels.some((entry) => entry.id === "genui.settings"),
        "genui.settings panel removed after disable"
      );
      report.assertToBeGreaterThan(
        beforeDisable,
        after.body.catalogRevision,
        "catalog revision advances after disable"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          status,
          before: catalog.body,
          after: after.body,
        },
      });
    }
  );
});
