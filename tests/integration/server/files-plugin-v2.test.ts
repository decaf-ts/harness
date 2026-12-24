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
import { FILES_PLUGIN, type CatalogBody } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-files-v2-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-files-v2-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: files plugin v2 contribution lifecycle", () => {
  const reporter = installReporter("integration-server-files-plugin-v2");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2248-files-plugin-v2" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [FILES_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - the v2 files plugin activates its bundle, contributes files.settings, and unwinds both on disable",
    async () => {
      const report = newReport();

      const status = (await server.loader.status()).find(
        (entry) => entry.name === FILES_PLUGIN
      );
      report.assertToBeDefined(status, "files plugin discovered");
      report.assertToBe(true, status?.enabled, "files plugin enabled");
      report.assertToEqual(["files"], status?.bundles, "files bundle resolved");
      report.assertToBe(undefined, status?.error, "files plugin has no error");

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
        (entry) => entry.id === "files.settings"
      );
      report.assertToBeDefined(panel, "files.settings panel in catalog");
      report.assertToBe("files", panel?.pluginId, "panel plugin id");
      report.assertToBe("sidebar", panel?.slot, "panel slot");
      report.assertToBe("FilesSettings", panel?.component, "panel component");

      const settings = await request<Record<string, any>>(
        `${baseUrl}/files/settings`
      );
      report.assertToBe(200, settings.status, "GET /files/settings status");
      report.assertToBe(true, settings.body.enabled, "files settings enabled");

      const beforeDisable = catalog.body.catalogRevision;
      await server.loader.disable(FILES_PLUGIN);

      const after = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions`
      );
      report.assertToBe(200, after.status, "catalog status after disable");
      report.assertToBe(
        false,
        after.body.panels.some((entry) => entry.id === "files.settings"),
        "files.settings panel removed after disable"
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
