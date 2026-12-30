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
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { TERMINAL_PLUGIN, type CatalogBody } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-terminal-v2-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-terminal-v2-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: terminal plugin v2 contribution lifecycle", () => {
  const reporter = installReporter("integration-server-terminal-plugin-v2");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2226-terminal-plugin-v2" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [TERMINAL_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - the v2 terminal plugin activates its bundle, exposes its services and tool, contributes terminal.settings, and unwinds both on disable",
    async () => {
      const report = newReport();

      const status = (await server.loader.status()).find(
        (entry) => entry.name === TERMINAL_PLUGIN
      );
      report.assertToBeDefined(status, "terminal plugin discovered");
      report.assertToBe(true, status?.enabled, "terminal plugin enabled");
      report.assertToEqual(
        ["terminal"],
        status?.bundles,
        "terminal bundle resolved"
      );
      report.assertToBe(
        undefined,
        status?.error,
        "terminal plugin has no error"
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
        (entry) => entry.id === "terminal.settings"
      );
      report.assertToBeDefined(panel, "terminal.settings panel in catalog");
      report.assertToBe("terminal", panel?.pluginId, "panel plugin id");
      report.assertToBe("sidebar", panel?.slot, "panel slot");
      report.assertToBe(
        "TerminalSettings",
        panel?.component,
        "panel component"
      );

      const interactions = await libService<Record<string, any>>(
        "harness-terminal-interactions"
      );
      report.assertToBeDefined(
        interactions,
        "harness-terminal-interactions service resolved"
      );
      report.assertToBe(
        "function",
        typeof interactions?.create,
        "harness-terminal-interactions exposes create()"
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
        "harness-terminal-questions no longer registered"
      );

      const approvals = await libService<Record<string, any>>(
        "harness-terminal-approvals"
      );
      report.assertToBeDefined(
        approvals,
        "harness-terminal-approvals service resolved"
      );
      report.assertToBe(
        "function",
        typeof approvals?.handle,
        "harness-terminal-approvals exposes handle()"
      );

      const surface = await libService<Record<string, any>>(
        "harness-terminal-surface"
      );
      report.assertToBeDefined(
        surface,
        "harness-terminal-surface service resolved"
      );
      report.assertToBe(
        "function",
        typeof surface?.snapshot,
        "harness-terminal-surface exposes snapshot()"
      );

      const registry = await libService<LibToolRegistry>("harness-tools");
      const tool = registry.get("ask_user") as
        | Record<string, any>
        | undefined;
      report.assertToBeDefined(tool, "core ask_user tool registered");
      report.assertToBe("ask_user", tool?.name, "tool name");

      const beforeDisable = catalog.body.catalogRevision;
      await server.loader.disable(TERMINAL_PLUGIN);

      report.assertToBe(
        tool,
        registry.get("ask_user"),
        "core ask_user tool stays after the terminal plugin is disabled"
      );
      const after = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions`
      );
      report.assertToBe(200, after.status, "catalog status after disable");
      report.assertToBe(
        false,
        after.body.panels.some((entry) => entry.id === "terminal.settings"),
        "terminal.settings panel removed after disable"
      );
      const section = {
        pluginId: "terminal",
        id: "terminal.settings",
        title: "Terminal",
        description: "Configure terminal interaction and approval behavior.",
        order: 60,
      };
      report.assertToEqual(
        [{ ...section, enabled: true }],
        catalog.body.settings.filter((entry: { pluginId: string }) => entry.pluginId === "terminal"),
        "settings section listed while the plugin is on"
      );
      report.assertToEqual(
        [{ ...section, enabled: false }],
        after.body.settings.filter((entry: { pluginId: string }) => entry.pluginId === "terminal"),
        "settings section still listed, as off, after disable"
      );
      const settings = await request<Record<string, any>>(
        `${baseUrl}/terminal/settings`
      );
      report.assertToBe(200, settings.status, "settings answer after disable");
      report.assertToBe("terminal", settings.body.id, "settings row");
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
