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
import { MODLENS_SKILL, MODLENS_TOOL, libSkills } from "./modlens-server-support";
import { MODLENS_PLUGIN, type CatalogBody } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-modlens-v2-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-modlens-v2-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: modlens plugin v2 contribution lifecycle", () => {
  const reporter = installReporter("integration-server-modlens-plugin-v2");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2225-modlens-plugin-v2" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [MODLENS_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - the v2 modlens plugin activates its bundle, exposes the vision service, contributes modlens.settings, and unwinds the panel on disable",
    async () => {
      const report = newReport();

      const status = (await server.loader.status()).find(
        (entry) => entry.name === MODLENS_PLUGIN
      );
      report.assertToBeDefined(status, "modlens plugin discovered");
      report.assertToBe(true, status?.enabled, "modlens plugin enabled");
      report.assertToEqual(
        ["modlens"],
        status?.bundles,
        "modlens bundle resolved"
      );
      report.assertToBe(undefined, status?.error, "modlens plugin has no error");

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
        (entry) => entry.id === "modlens.settings"
      );
      report.assertToBeDefined(panel, "modlens.settings panel in catalog");
      report.assertToBe("modlens", panel?.pluginId, "panel plugin id");
      report.assertToBe("sidebar.settings", panel?.slot, "panel slot");
      report.assertToBe(
        "ModlensSettings",
        panel?.component,
        "panel component"
      );

      const vision = await libService<{
        describe(): Promise<Array<Record<string, any>>>;
      }>("harness-modlens");
      report.assertToBeDefined(vision, "harness-modlens service resolved");
      report.assertToBe(
        "function",
        typeof vision?.describe,
        "harness-modlens service exposes describe()"
      );
      const described = await vision.describe();
      report.assertToBe(
        5,
        described.length,
        "describe() reports the five canonical providers"
      );

      const registry = await libService<LibToolRegistry>("harness-tools");
      const tool = registry.get(MODLENS_TOOL) as Record<string, any> | undefined;
      report.assertToBeDefined(tool, "modlens_read_image tool registered");
      report.assertToBe(MODLENS_TOOL, tool?.name, "tool name");

      const skills = await libSkills();
      const skillCatalog = await skills.catalog();
      report.assertToBe(
        true,
        skillCatalog.some((entry) => entry.name === MODLENS_SKILL),
        "modlens skill registered"
      );

      const beforeDisable = catalog.body.catalogRevision;
      await server.loader.disable(MODLENS_PLUGIN);

      const after = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions`
      );
      report.assertToBe(200, after.status, "catalog status after disable");
      report.assertToBe(
        false,
        after.body.panels.some((entry) => entry.id === "modlens.settings"),
        "modlens.settings panel removed after disable"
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
          described,
          skillNames: skillCatalog.map((entry) => entry.name),
          before: catalog.body,
          after: after.body,
        },
      });
    }
  );
});
