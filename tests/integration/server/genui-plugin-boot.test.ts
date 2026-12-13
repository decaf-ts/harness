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
  GENUI_PLUGIN,
  genuiPluginDirectory,
  genuiPluginVersion,
  libPrompts,
  libService,
  libSkills,
  type LibToolRegistry,
} from "./genui-server-support";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-genui-boot-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

jest.setTimeout(60000);

describe("harness server integration: genui plugin discovery, activation and registrations", () => {
  const reporter = installReporter("integration-server-genui-plugin-boot");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2028-genui-boot" },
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
  });

  void itReportsOnFailure(
    "STEP 1 - the allowlist activates genui and registers prompt sections, tools, skill and surface",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      const plugin = discovered.find((entry) => entry.name === GENUI_PLUGIN);
      report.assertToBeDefined(plugin, "genui plugin discovered");
      report.assertToBe(genuiPluginVersion(), plugin?.version, "genui manifest version");
      report.assertToBe(
        genuiPluginDirectory(),
        plugin?.directory,
        "genui plugin resolved through the workspace symlink"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === GENUI_PLUGIN
      );
      report.assertToBe(true, status?.enabled, "genui plugin active");
      report.assertToEqual(["genui"], status?.bundles, "genui bundle resolved");
      report.assertToBe("process", status?.trustModel, "genui trust model");
      report.assertToBe(undefined, status?.error, "genui plugin has no error");

      const plugins = await request<Array<Record<string, any>>>(`${baseUrl}/plugins`);
      report.assertToBe(200, plugins.status, "GET /plugins status");
      report.assertToBe(
        true,
        plugins.body.find((entry) => entry.name === GENUI_PLUGIN)?.enabled,
        "GET /plugins reports enabled"
      );

      const prompts = await libPrompts();
      const assembled = await prompts.assemble({});
      const sectionNames = assembled.sections.map((section) => section.name);
      report.assertToBe(true, sectionNames.includes("genui:fence"), "fence section registered");
      report.assertToBe(true, sectionNames.includes("genui:reference"), "reference section registered");
      report.assertToContain(assembled.system, "Render reply UI with a `dsh-ui` JSON block", "fence text assembled");
      report.assertToContain(assembled.system, "Component vocabulary (only these types are allowed)", "reference text assembled");

      const tools = await libService<LibToolRegistry>("harness-tools");
      const renderUi = tools.get("render_ui") as Record<string, any> | undefined;
      const validate = tools.get("validate_dsh_ui") as Record<string, any> | undefined;
      report.assertToBeDefined(renderUi, "render_ui tool registered");
      report.assertToBeDefined(validate, "validate_dsh_ui tool registered");
      report.assertToBe(false, renderUi?.requiresApproval, "render_ui needs no approval");
      report.assertToBe(false, validate?.requiresApproval, "validate_dsh_ui needs no approval");
      report.assertToBe(true, Boolean((renderUi?.parameters as Record<string, any>)?.properties?.spec), "render_ui accepts a spec");
      report.assertToBe(true, Boolean((validate?.parameters as Record<string, any>)?.properties?.spec), "validate accepts a spec");

      const skills = await libSkills();
      const catalog = await skills.catalog();
      const genui = catalog.find((skill) => skill.name === "genui");
      report.assertToBeDefined(genui, "genui present in the skill catalog");
      report.assertToContain(genui?.description ?? "", "dsh-ui", "catalog description from SKILL.md");
      let loaded: { content: string } | undefined;
      try {
        loaded = await skills.load("genui");
      } catch {
        loaded = undefined;
      }
      report.assertToBeDefined(loaded, "genui skill body loads");
      report.assertToContain(loaded?.content ?? "", "# GenUI", "audited SKILL.md body loaded");

      const asset = await fetch(`${baseUrl}/genui/assets/missing.js`);
      report.assertToBe(404, asset.status, "genui controller handles a missing asset");
      report.assertToBe(
        "nosniff",
        asset.headers.get("x-content-type-options"),
        "genui controller sets nosniff even on a 404"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          plugin,
          status,
          sectionNames,
          tools: tools.list().map((tool) => tool.name),
          catalog: catalog.map((skill) => skill.name),
        },
      });
    }
  );
});
