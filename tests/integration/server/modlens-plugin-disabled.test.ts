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
import { serverUrl } from "./server-support";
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

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-modlens-disabled-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.MODLENS__ENABLED = "false";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: MODLENS__ENABLED=false suppresses every registration", () => {
  const reporter = installReporter("integration-server-modlens-disabled");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2062-modlens-disabled" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [MODLENS_PLUGIN],
    });
    serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - the allowlisted plugin activates but its disabled flag skips tool, skill and prompt",
    async () => {
      const report = newReport();

      const status = (await server.loader.status()).find(
        (entry) => entry.name === MODLENS_PLUGIN
      );
      report.assertToBe(true, status?.enabled, "loader still activates the plugin");
      report.assertToBe(
        undefined,
        status?.error,
        "disabled registration is not a loader error"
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
