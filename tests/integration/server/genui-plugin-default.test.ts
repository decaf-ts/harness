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
  libPrompts,
  libService,
  type LibToolRegistry,
} from "./genui-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-genui-default-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: genui plugin enabled by default", () => {
  const reporter = installReporter("integration-server-genui-plugin-default");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2028-genui-default" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - booting with no explicit plugin list activates genui",
    async () => {
      const report = newReport();

      const plugins = await request<Array<Record<string, any>>>(`${baseUrl}/plugins`);
      report.assertToBe(200, plugins.status, "GET /plugins status");
      report.assertToBe(
        true,
        plugins.body.find((entry) => entry.name === GENUI_PLUGIN)?.enabled,
        "GET /plugins reports genui enabled by default"
      );

      const prompts = await libPrompts();
      const assembled = await prompts.assemble({});
      const sectionNames = assembled.sections.map((section) => section.name);
      report.assertToBe(true, sectionNames.includes("genui:fence"), "fence section registered");
      report.assertToBe(true, sectionNames.includes("genui:reference"), "reference section registered");

      const tools = await libService<LibToolRegistry>("harness-tools");
      report.assertToBeDefined(tools.get("render_ui"), "render_ui tool registered");
      report.assertToBeDefined(tools.get("validate_decaf_ui"), "validate_decaf_ui tool registered");
      report.assertToBeDefined(tools.get("validate_dsh_ui"), "validate_dsh_ui alias registered");

      await submitReport(reporter, report, {
        status: 200,
        data: { sectionNames, tools: tools.list().map((tool) => tool.name) },
      });
    }
  );
});

describe("harness server integration: genui plugin disabled beats the default", () => {
  const disabledReporter = installReporter("integration-server-genui-default-disabled");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2028-genui-default-disabled" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      disabledPlugins: [GENUI_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
  });

  void itReportsOnFailure(
    "STEP 1 - an explicit disabledPlugins entry turns the default plugin off",
    async () => {
      const report = newReport();

      const plugins = await request<Array<Record<string, any>>>(`${baseUrl}/plugins`);
      report.assertToBe(200, plugins.status, "GET /plugins status");
      report.assertToBe(
        false,
        plugins.body.find((entry) => entry.name === GENUI_PLUGIN)?.enabled,
        "GET /plugins reports genui disabled"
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

      await submitReport(disabledReporter, report, {
        status: 200,
        data: { sectionNames, tools: tools.list().map((tool) => tool.name) },
      });
    }
  );
});
