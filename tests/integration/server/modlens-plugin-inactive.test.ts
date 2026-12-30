import "reflect-metadata";
import { mkdtempSync } from "node:fs";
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
  type LibToolRegistry,
} from "./modlens-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-modlens-inactive-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: modlens stays inactive when not allowlisted", () => {
  const reporter = installReporter("integration-server-modlens-inactive");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2062-modlens-inactive" },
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
    "STEP 1 - the discovered but non-allowlisted plugin registers no tool, skill or prompt section",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      report.assertToBe(
        true,
        discovered.some((entry) => entry.name === MODLENS_PLUGIN),
        "modlens plugin discovered"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === MODLENS_PLUGIN
      );
      report.assertToBe(false, status?.enabled, "loader keeps modlens disabled");

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "GET /plugins status");
      report.assertToBe(
        false,
        plugins.body.find((entry) => entry.name === MODLENS_PLUGIN)?.enabled,
        "GET /plugins shows modlens disabled"
      );

      const registry = await libService<LibToolRegistry>("harness-tools");
      report.assertToBe(
        undefined,
        registry.get(MODLENS_TOOL),
        "modlens_read_image absent"
      );

      const skills = await libSkills();
      const catalog = await skills.catalog();
      report.assertToBe(
        false,
        catalog.some((skill) => skill.name === MODLENS_SKILL),
        "modlens skill absent from the catalog"
      );

      const prompts = await libPrompts();
      const assembled = await prompts.assemble({});
      report.assertToBe(
        false,
        assembled.sections.some(
          (section) => section.name === MODLENS_PROMPT_SECTION
        ),
        "vision-bridge section absent"
      );
      report.assertToBe(
        false,
        assembled.system.includes(MODLENS_TOOL),
        "no modlens guidance in the assembled prompt"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          status,
          catalog: catalog.map((entry) => entry.name),
          sections: assembled.sections.map((entry) => entry.name),
        },
      });
    }
  );
});
