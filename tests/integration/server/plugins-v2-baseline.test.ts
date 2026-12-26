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
  EXISTING_PLUGINS,
  MEMORY_PLUGIN,
  MODLENS_PLUGIN,
  SIDE_PANEL_SETTINGS_PANEL,
  TERMINAL_PLUGIN,
  WORKFLOW_PLUGIN,
  type CatalogBody,
} from "./plugins-v2-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-plugins-v2-baseline-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-plugins-v2-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: plugin loader v2 baseline parity", () => {
  const reporter = installReporter("integration-server-plugins-v2-baseline");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2220-plugins-v2-baseline" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: EXISTING_PLUGINS,
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - all six first-party plugins activate through loader v2, each contributes its v2 panel, and the rest of the catalog stays empty",
    async () => {
      const report = newReport();

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");

      const statuses = await server.loader.status();

      for (const name of EXISTING_PLUGINS) {
        const status = statuses.find((entry) => entry.name === name);
        report.assertToBeDefined(status, `${name} discovered`);
        report.assertToBe(true, status?.enabled, `${name} enabled`);
        report.assertToBe(
          undefined,
          status?.error,
          `${name} has no activation error`
        );

        const listed = plugins.body.find((entry) => entry.name === name);
        report.assertToBe(true, listed?.enabled, `${name} listed as enabled`);
        report.assertToBe(
          "process",
          listed?.trustModel,
          `${name} reports process trust`
        );
      }

      const catalog = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions`
      );
      report.assertToBe(200, catalog.status, "catalog status");
      report.assertToBeGreaterThanOrEqual(
        1,
        catalog.body.catalogRevision,
        "catalog revision"
      );
      report.assertToEqual(
        ["workspaces"],
        catalog.body.pages.map((page) => page.id),
        "only the page of the locked workspaces plugin"
      );
      report.assertToEqual([], catalog.body.flow, "no flow contributions");
      report.assertToEqual([], catalog.body.theme, "no theme contributions");
      report.assertToEqual([], catalog.body.locales, "no locale contributions");

      report.assertToBe(
        9,
        catalog.body.panels.length,
        "the seven plugin panels, the skill source of the locked chat plugin and the settings of the locked side-panel plugin are the only panel contributors"
      );
      report.assertToEqual(
        CHAT_SKILL_SOURCE_PANEL,
        catalog.body.panels.find((entry) => entry.id === "skill.source"),
        "the locked chat plugin keeps its skill source panel"
      );
      report.assertToEqual(
        SIDE_PANEL_SETTINGS_PANEL,
        catalog.body.panels.find((entry) => entry.id === "side-panel.settings"),
        "the locked side-panel plugin keeps its settings panel"
      );

      const filesPanel = catalog.body.panels.find(
        (entry) => entry.id === "files.settings"
      );
      report.assertToBeDefined(filesPanel, "files.settings panel in catalog");
      report.assertToBe("files", filesPanel?.pluginId, "files panel plugin id");
      report.assertToBe("sidebar", filesPanel?.slot, "files panel slot");
      report.assertToBe(
        "FilesSettings",
        filesPanel?.component,
        "files panel component"
      );

      const genuiPanel = catalog.body.panels.find(
        (entry) => entry.id === "genui.settings"
      );
      report.assertToBeDefined(genuiPanel, "genui.settings panel in catalog");
      report.assertToBe("genui", genuiPanel?.pluginId, "gen-ui panel plugin id");
      report.assertToBe("sidebar.settings", genuiPanel?.slot, "gen-ui panel slot");
      report.assertToBe(
        "GenuiSettings",
        genuiPanel?.component,
        "gen-ui panel component"
      );

      const memoryPanel = catalog.body.panels.find(
        (entry) => entry.id === "memory.settings"
      );
      report.assertToBeDefined(memoryPanel, "memory.settings panel in catalog");
      report.assertToBe(
        "memory",
        memoryPanel?.pluginId,
        "memory panel plugin id"
      );
      report.assertToBe("sidebar.settings", memoryPanel?.slot, "memory panel slot");
      report.assertToBe(
        "MemorySettings",
        memoryPanel?.component,
        "memory panel component"
      );

      const modlensPanel = catalog.body.panels.find(
        (entry) => entry.id === "modlens.settings"
      );
      report.assertToBeDefined(
        modlensPanel,
        "modlens.settings panel in catalog"
      );
      report.assertToBe(
        "modlens",
        modlensPanel?.pluginId,
        "modlens panel plugin id"
      );
      report.assertToBe("sidebar.settings", modlensPanel?.slot, "modlens panel slot");
      report.assertToBe(
        "ModlensSettings",
        modlensPanel?.component,
        "modlens panel component"
      );

      const terminalPanel = catalog.body.panels.find(
        (entry) => entry.id === "terminal.settings"
      );
      report.assertToBeDefined(
        terminalPanel,
        "terminal.settings panel in catalog"
      );
      report.assertToBe(
        "terminal",
        terminalPanel?.pluginId,
        "terminal panel plugin id"
      );
      report.assertToBe("sidebar", terminalPanel?.slot, "terminal panel slot");
      report.assertToBe(
        "TerminalSettings",
        terminalPanel?.component,
        "terminal panel component"
      );

      const workflowPanel = catalog.body.panels.find(
        (entry) => entry.id === "workflow.settings"
      );
      report.assertToBeDefined(
        workflowPanel,
        "workflow.settings panel in catalog"
      );
      report.assertToBe(
        "workflow",
        workflowPanel?.pluginId,
        "workflow panel plugin id"
      );
      report.assertToBe("sidebar", workflowPanel?.slot, "workflow panel slot");
      report.assertToBe(
        "WorkflowSettings",
        workflowPanel?.component,
        "workflow panel component"
      );

      // The page of the workflow settings, on the contract; `workflow.settings` above is its older panel.
      report.assertToBe(
        "sidebar.settings",
        catalog.body.panels.find((entry) => entry.id === "workflow.preferences")?.slot,
        "workflow.preferences panel slot"
      );

      const memoryStatus = statuses.find(
        (entry) => entry.name === MEMORY_PLUGIN
      );
      report.assertToBeDefined(memoryStatus, "memory plugin discovered");
      report.assertToBe(true, memoryStatus?.enabled, "memory plugin enabled");
      report.assertToEqual(
        ["memory"],
        memoryStatus?.bundles,
        "memory bundle resolved"
      );

      const modlensStatus = statuses.find(
        (entry) => entry.name === MODLENS_PLUGIN
      );
      report.assertToBeDefined(modlensStatus, "modlens plugin discovered");
      report.assertToBe(true, modlensStatus?.enabled, "modlens plugin enabled");
      report.assertToEqual(
        ["modlens"],
        modlensStatus?.bundles,
        "modlens bundle resolved"
      );

      const terminalStatus = statuses.find(
        (entry) => entry.name === TERMINAL_PLUGIN
      );
      report.assertToBeDefined(terminalStatus, "terminal plugin discovered");
      report.assertToBe(
        true,
        terminalStatus?.enabled,
        "terminal plugin enabled"
      );
      report.assertToEqual(
        ["terminal"],
        terminalStatus?.bundles,
        "terminal bundle resolved"
      );

      const workflowStatus = statuses.find(
        (entry) => entry.name === WORKFLOW_PLUGIN
      );
      report.assertToBeDefined(workflowStatus, "workflow plugin discovered");
      report.assertToBe(
        true,
        workflowStatus?.enabled,
        "workflow plugin enabled"
      );
      report.assertToEqual(
        ["workflow"],
        workflowStatus?.bundles,
        "workflow bundle resolved"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { catalog: catalog.body, plugins: plugins.body },
      });
    }
  );
});
