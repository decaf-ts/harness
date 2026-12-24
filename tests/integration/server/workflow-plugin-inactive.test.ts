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
  WORKFLOW_PLUGIN,
} from "./workflow-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-workflow-inactive-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: workflow plugin stays disabled when not allowlisted", () => {
  const reporter = installReporter("integration-server-workflow-inactive");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1958-workflow-inactive" },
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
    "STEP 1 - the discovered workflow plugin is listed but inactive and registers no tools or routes",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      report.assertToBe(
        true,
        discovered.some((entry) => entry.name === WORKFLOW_PLUGIN),
        "workflow plugin discovered"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === WORKFLOW_PLUGIN
      );
      report.assertToBe(false, status?.enabled, "loader keeps it disabled");

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "GET /plugins status");
      const listed = plugins.body.find(
        (entry) => entry.name === WORKFLOW_PLUGIN
      );
      report.assertToBeDefined(listed, "plugin listed");
      report.assertToBe(false, listed?.enabled, "GET /plugins shows disabled");

      const registry = await libService<LibToolRegistry>("harness-tools");
      for (const tool of [
        "pstack_models",
        "pstack_roles",
        "pstack_subagent",
        "pstack_interrupt",
      ]) {
        report.assertToBe(
          undefined,
          registry.get(tool),
          `${tool} is not registered`
        );
      }

      const presets = await request<Record<string, any>>(
        `${baseUrl}/workflow/presets`
      );
      report.assertToBe(404, presets.status, "workflow controller is not mounted");
      const roles = await request<Record<string, any>>(`${baseUrl}/workflow/roles`);
      report.assertToBe(404, roles.status, "workflow roles route is absent");
      const settings = await request<Record<string, any>>(
        `${baseUrl}/workflow/settings`
      );
      report.assertToBe(404, settings.status, "workflow settings route is absent");

      const skills = await libService<{
        catalog(): Promise<Array<Record<string, any>>>;
      }>("harness-skills");
      const names = (await skills.catalog()).map((entry) => entry.name);
      report.assertToBe(false, names.includes("poteto-mode"), "no bundled skills registered");

      await submitReport(reporter, report, {
        status: 200,
        data: { status, listed, presets: presets.status, skills: names.length },
      });
    }
  );
});
