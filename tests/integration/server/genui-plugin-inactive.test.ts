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
  GENUI_PLUGIN,
  genuiPluginVersion,
  libPrompts,
  libService,
  libSkills,
  type LibToolRegistry,
} from "./genui-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-genui-inactive-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: genui plugin stays inactive without the allowlist", () => {
  const reporter = installReporter("integration-server-genui-inactive");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2028-genui-inactive" },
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
    "STEP 1 - the loader discovers genui but leaves it inactive and mounts no surface",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      const plugin = discovered.find((entry) => entry.name === GENUI_PLUGIN);
      report.assertToBeDefined(plugin, "genui plugin discovered");
      report.assertToBe(genuiPluginVersion(), plugin?.version, "genui manifest version");

      const status = (await server.loader.status()).find(
        (entry) => entry.name === GENUI_PLUGIN
      );
      report.assertToBe(false, status?.enabled, "genui stays disabled");

      const plugins = await request<Array<Record<string, any>>>(`${baseUrl}/plugins`);
      report.assertToBe(200, plugins.status, "GET /plugins status");
      report.assertToBe(
        false,
        plugins.body.find((entry) => entry.name === GENUI_PLUGIN)?.enabled,
        "GET /plugins reports disabled"
      );

      const prompts = await libPrompts();
      const assembled = await prompts.assemble({});
      const sectionNames = assembled.sections.map((section) => section.name);
      report.assertToBe(false, sectionNames.includes("genui:fence"), "fence section absent");
      report.assertToBe(false, sectionNames.includes("genui:reference"), "reference section absent");

      const tools = await libService<LibToolRegistry>("harness-tools");
      report.assertToBe(undefined, tools.get("render_ui"), "render_ui tool absent");
      report.assertToBe(undefined, tools.get("validate_decaf_ui"), "validate_decaf_ui tool absent");
      report.assertToBe(undefined, tools.get("validate_dsh_ui"), "validate_dsh_ui alias absent");

      const skills = await libSkills();
      const catalog = await skills.catalog();
      report.assertToBe(
        false,
        catalog.some((skill) => skill.name === "genui"),
        "genui skill absent from the catalog"
      );

      const action = await postJson<Record<string, any>>(`${baseUrl}/genui/actions`, {
        sessionId: "any-session",
        name: "submit",
        payload: {},
      });
      report.assertToBe(404, action.status, "POST /genui/actions is not mounted");

      const asset = await request(`${baseUrl}/genui/assets/engine.js`);
      report.assertToBe(404, asset.status, "GET /genui/assets is not mounted");

      await submitReport(reporter, report, {
        status: 200,
        data: { plugin, status, sectionNames, catalog: catalog.map((skill) => skill.name) },
      });
    }
  );
});
