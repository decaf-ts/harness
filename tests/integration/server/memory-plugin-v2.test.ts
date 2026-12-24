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
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { MEMORY_PLUGIN, type CatalogBody } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-memory-v2-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-memory-v2-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: memory plugin v2 contribution lifecycle", () => {
  const reporter = installReporter("integration-server-memory-plugin-v2");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2224-memory-plugin-v2" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [MEMORY_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - the v2 memory plugin activates its bundle, contributes memory.settings, and unwinds both on disable",
    async () => {
      const report = newReport();

      const status = (await server.loader.status()).find(
        (entry) => entry.name === MEMORY_PLUGIN
      );
      report.assertToBeDefined(status, "memory plugin discovered");
      report.assertToBe(true, status?.enabled, "memory plugin enabled");
      report.assertToEqual(["memory"], status?.bundles, "memory bundle resolved");
      report.assertToBe(undefined, status?.error, "memory plugin has no error");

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
        (entry) => entry.id === "memory.settings"
      );
      report.assertToBeDefined(panel, "memory.settings panel in catalog");
      report.assertToBe("memory", panel?.pluginId, "panel plugin id");
      report.assertToBe("sidebar.settings", panel?.slot, "panel slot");
      report.assertToBe("MemorySettings", panel?.component, "panel component");

      const memory = await libService<Record<string, any>>("harness-memory");
      report.assertToBeDefined(memory, "harness-memory service resolved");
      report.assertToBe(
        "function",
        typeof memory?.remember,
        "harness-memory service exposes remember()"
      );

      const beforeDisable = catalog.body.catalogRevision;
      await server.loader.disable(MEMORY_PLUGIN);

      const after = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions`
      );
      report.assertToBe(200, after.status, "catalog status after disable");
      report.assertToBe(
        false,
        after.body.panels.some((entry) => entry.id === "memory.settings"),
        "memory.settings panel removed after disable"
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
