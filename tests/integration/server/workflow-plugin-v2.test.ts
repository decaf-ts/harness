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
import { WORKFLOW_PLUGIN, type CatalogBody } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workflow-v2-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-workflow-v2-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: workflow plugin v2 contribution lifecycle", () => {
  const reporter = installReporter("integration-server-workflow-plugin-v2");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2227-workflow-plugin-v2" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [WORKFLOW_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - the v2 workflow plugin activates its bundle, exposes its services and tools, contributes workflow.settings, and unwinds both on disable",
    async () => {
      const report = newReport();

      const status = (await server.loader.status()).find(
        (entry) => entry.name === WORKFLOW_PLUGIN
      );
      report.assertToBeDefined(status, "workflow plugin discovered");
      report.assertToBe(true, status?.enabled, "workflow plugin enabled");
      report.assertToEqual(
        ["workflow"],
        status?.bundles,
        "workflow bundle resolved"
      );
      report.assertToBe(
        undefined,
        status?.error,
        "workflow plugin has no error"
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
        (entry) => entry.id === "workflow.settings"
      );
      report.assertToBeDefined(
        panel,
        "workflow.settings panel in catalog"
      );
      report.assertToBe("workflow", panel?.pluginId, "panel plugin id");
      report.assertToBe("sidebar", panel?.slot, "panel slot");
      report.assertToBe(
        "WorkflowSettings",
        panel?.component,
        "panel component"
      );

      const catalogue = await libService<Record<string, any>>(
        "harness-workflow-catalogue"
      );
      report.assertToBeDefined(
        catalogue,
        "harness-workflow-catalogue service resolved"
      );
      report.assertToBe(
        "function",
        typeof catalogue?.catalogue,
        "harness-workflow-catalogue exposes catalogue()"
      );

      const roles = await libService<Record<string, any>>(
        "harness-workflow-roles"
      );
      report.assertToBeDefined(
        roles,
        "harness-workflow-roles service resolved"
      );
      report.assertToBe(
        "function",
        typeof roles?.snapshot,
        "harness-workflow-roles exposes snapshot()"
      );

      const subagents = await libService<Record<string, any>>(
        "harness-workflow-subagents"
      );
      report.assertToBeDefined(
        subagents,
        "harness-workflow-subagents service resolved"
      );
      report.assertToBe(
        "function",
        typeof subagents?.delegate,
        "harness-workflow-subagents exposes delegate()"
      );

      const readonly = await libService<Record<string, any>>(
        "harness-workflow-readonly"
      );
      report.assertToBeDefined(
        readonly,
        "harness-workflow-readonly service resolved"
      );
      report.assertToBe(
        "function",
        typeof readonly?.isReadonly,
        "harness-workflow-readonly exposes isReadonly()"
      );

      const poteto = await libService<Record<string, any>>(
        "harness-workflow-poteto"
      );
      report.assertToBeDefined(
        poteto,
        "harness-workflow-poteto service resolved"
      );
      report.assertToBe(
        "function",
        typeof poteto?.status,
        "harness-workflow-poteto exposes status()"
      );

      const preferences = await libService<Record<string, any>>(
        "harness-workflow-preferences"
      );
      report.assertToBeDefined(
        preferences,
        "harness-workflow-preferences service resolved"
      );
      report.assertToBe(
        "function",
        typeof preferences?.get,
        "harness-workflow-preferences exposes get()"
      );

      const registry = await libService<LibToolRegistry>("harness-tools");
      for (const name of [
        "pstack_models",
        "pstack_roles",
        "pstack_subagent",
        "pstack_interrupt",
      ]) {
        const tool = registry.get(name) as Record<string, any> | undefined;
        report.assertToBeDefined(tool, `${name} tool registered`);
        report.assertToBe(name, tool?.name, `${name} tool name`);
      }

      const beforeDisable = catalog.body.catalogRevision;
      await server.loader.disable(WORKFLOW_PLUGIN);

      const after = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions`
      );
      report.assertToBe(200, after.status, "catalog status after disable");
      report.assertToBe(
        false,
        after.body.panels.some((entry) => entry.id === "workflow.settings"),
        "workflow.settings panel removed after disable"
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
