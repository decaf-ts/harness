import "reflect-metadata";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libPrompts,
  libService,
  libSkills,
  MODLENS_PLUGIN,
  MODLENS_PROMPT_SECTION,
  MODLENS_SKILL,
  MODLENS_TOOL,
  modlensPluginDirectory,
  type LibToolRegistry,
} from "./modlens-server-support";
import { ModlensSkillProvider } from "../../../plugins/modlens/src/skill/ModlensSkillProvider";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-modlens-boot-"));
const MODLENS_PLUGIN_VERSION = (
  JSON.parse(readFileSync(join(__dirname, "../../../plugins/modlens/package.json"), "utf8")) as {
    version: string;
  }
).version;

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: modlens plugin discovery and registration", () => {
  const reporter = installReporter("integration-server-modlens-plugin-boot");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2062-modlens-boot" },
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
  });

  void itReportsOnFailure(
    "STEP 1 - the real loader discovers and activates the modlens plugin",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      const plugin = discovered.find((entry) => entry.name === MODLENS_PLUGIN);
      report.assertToBeDefined(plugin, "modlens plugin discovered");
      report.assertToBe(MODLENS_PLUGIN_VERSION, plugin?.version, "modlens version");
      report.assertToBe(
        modlensPluginDirectory(),
        plugin?.directory,
        "modlens resolved through the workspace symlink"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === MODLENS_PLUGIN
      );
      report.assertToBe(true, status?.enabled, "modlens plugin enabled");
      report.assertToEqual(["modlens"], status?.bundles, "modlens bundle resolved");
      report.assertToBe("process", status?.trustModel, "modlens trust model");
      report.assertToBe(undefined, status?.error, "modlens has no loader error");

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "GET /plugins status");
      report.assertToBe(
        true,
        plugins.body.find((entry) => entry.name === MODLENS_PLUGIN)?.enabled,
        "GET /plugins shows modlens enabled"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { plugin, status, listed: plugins.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the tool, skill and prompt section are registered with the expected shapes",
    async () => {
      const report = newReport();
      const registry = await libService<LibToolRegistry>("harness-tools");
      const tool = registry.get(MODLENS_TOOL) as Record<string, any> | undefined;

      report.assertToBeDefined(tool, "modlens_read_image registered");
      report.assertToBe(MODLENS_TOOL, tool?.name, "tool name");
      report.assertToBe(false, tool?.requiresApproval, "tool approval default false");
      report.assertToEqual(
        ["path"],
        tool?.parameters?.required,
        "only path is required"
      );
      report.assertToBe(
        false,
        tool?.parameters?.additionalProperties,
        "tool parameters are closed"
      );
      report.assertToBe(
        "string",
        tool?.parameters?.properties?.path?.type,
        "path parameter type"
      );
      report.assertToBe(
        "string",
        tool?.parameters?.properties?.prompt?.type,
        "prompt parameter type"
      );

      const skills = await libSkills();
      const catalog = await skills.catalog();
      const modlens = catalog.find((skill) => skill.name === MODLENS_SKILL);
      report.assertToBeDefined(modlens, "modlens present in the skill catalog");
      report.assertToBe("custom", modlens?.source, "modlens bundled source");
      report.assertToContain(
        String(modlens?.description).toLowerCase(),
        "vision",
        "catalog description from SKILL.md"
      );
      report.assertToContain(
        String(modlens?.path),
        join("skills", "modlens"),
        "catalog path under the bundled skill tree"
      );

      const loaded = await skills.load(MODLENS_SKILL);
      report.assertToBe("custom", loaded.source, "loaded modlens source");
      report.assertToContain(loaded.content, "# ModLens", "loaded SKILL.md body");
      report.assertToContain(
        loaded.content,
        MODLENS_TOOL,
        "loaded body names the tool"
      );

      const bundled = await new ModlensSkillProvider(
        modlensPluginDirectory()
      ).discover();
      report.assertToBe(1, bundled.length, "one bundled skill candidate");
      report.assertToBe(50, bundled[0]?.rank, "bundled rank 50");
      report.assertToBe(MODLENS_SKILL, bundled[0]?.name, "bundled skill name");

      const prompts = await libPrompts();
      const assembled = await prompts.assemble({});
      const sectionNames = assembled.sections.map((section) => section.name);
      report.assertToBe(
        true,
        sectionNames.includes(MODLENS_PROMPT_SECTION),
        "vision-bridge section registered"
      );
      report.assertToContain(
        assembled.system,
        MODLENS_TOOL,
        "prompt guidance assembled"
      );
      report.assertToBe(
        true,
        assembled.tools.some((entry) => entry.name === MODLENS_TOOL),
        "tool schema exposed to the model"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          tool,
          catalog: catalog.map((entry) => entry.name),
          sectionNames,
        },
      });
    }
  );
});
