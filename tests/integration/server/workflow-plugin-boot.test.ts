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
  toolCall,
} from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  libSessions,
  libWorkflow,
  type LibToolRegistry,
  WORKFLOW_PLUGIN,
  workflowPluginDirectory,
  workflowPluginVersion,
} from "./workflow-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workflow-boot-"));

delete process.env.WORKFLOW__SURFACE__ENABLED;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: workflow plugin activation, skills, tools and catalogue", () => {
  const reporter = installReporter("integration-server-workflow-boot");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-1958-workflow-boot" },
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
  });

  void itReportsOnFailure(
    "STEP 1 - the real loader discovers and activates the workflow plugin through the allowlist",
    async () => {
      const report = newReport();

      const discovered = await server.loader.discover();
      const plugin = discovered.find((entry) => entry.name === WORKFLOW_PLUGIN);
      report.assertToBeDefined(plugin, "workflow plugin discovered");
      report.assertToBe(workflowPluginVersion(), plugin?.version, "workflow plugin version");
      report.assertToBe(
        workflowPluginDirectory(),
        plugin?.directory,
        "workflow plugin discovered through the workspace symlink"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === WORKFLOW_PLUGIN
      );
      report.assertToBe(true, status?.enabled, "workflow plugin enabled");
      report.assertToEqual(
        ["workflow"],
        status?.bundles,
        "workflow bundle resolved"
      );
      report.assertToBe(
        "process",
        status?.trustModel,
        "workflow plugin trust model"
      );
      report.assertToBe(undefined, status?.error, "workflow plugin has no error");

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "GET /plugins status");
      const listed = plugins.body.find(
        (entry) => entry.name === WORKFLOW_PLUGIN
      );
      report.assertToBe(true, listed?.enabled, "GET /plugins shows enabled");
      report.assertToBe("process", listed?.trustModel, "listed trust model");

      await submitReport(reporter, report, {
        status: 200,
        data: { plugin, status, listed },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the bundled skills catalogue serves authored, generated and vendored trees without retro or make-bot-ui",
    async () => {
      const report = newReport();
      const skills = await libService<{
        catalog(): Promise<Array<Record<string, any>>>;
        load(name: string): Promise<Record<string, any>>;
      }>("harness-skills");

      const catalog = await skills.catalog();
      const names = catalog.map((entry) => entry.name);
      report.assertToBe(true, names.includes("poteto-mode"), "poteto-mode present");
      report.assertToBe(true, names.includes("decision-write"), "decision-write present");
      report.assertToBe(false, names.includes("retro"), "retro removed");
      report.assertToBe(false, names.includes("make-bot-ui"), "make-bot-ui excluded");

      const authored = catalog.find((entry) => entry.name === "decision-write");
      report.assertToContain(
        String(authored?.path),
        join("skills", "authored"),
        "decision-write comes from the authored tree"
      );
      const generated = catalog.find((entry) => entry.name === "poteto-mode");
      report.assertToContain(
        String(generated?.path),
        join("skills", "pstack", "skills"),
        "poteto-mode comes from the generated tree"
      );
      const vendored = catalog.find(
        (entry) => entry.name === "domain-modeling"
      );
      report.assertToContain(
        String(vendored?.path),
        join("skills", "vendored"),
        "domain-modeling comes from the vendored tree"
      );

      const loaded = await skills.load("poteto-mode");
      report.assertToBe("custom", loaded.source, "loaded poteto-mode source");
      report.assertToBeGreaterThan(
        200,
        String(loaded.content).length,
        "loaded poteto-mode body length"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          count: catalog.length,
          decisionWrite: authored,
          potetoMode: generated,
          vendored,
          retroPresent: names.includes("retro"),
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - pstack tools are registered and report the live mock provider, model, and nine roles",
    async () => {
      const report = newReport();
      const registry = await libService<LibToolRegistry>("harness-tools");
      const names = registry.list().map((entry) => entry.name);
      for (const tool of [
        "pstack_models",
        "pstack_roles",
        "pstack_subagent",
        "pstack_interrupt",
      ]) {
        report.assertToBe(true, names.includes(tool), `${tool} registered`);
      }

      const sessions = await libSessions();
      const session = await sessions.createSession({
        title: "workflow tool catalogue",
      });
      const results = await registry.execute(session.sessionId, [
        toolCall("call-models", "pstack_models"),
        toolCall("call-roles", "pstack_roles"),
      ]);
      report.assertToBe(2, results.length, "two tool results");
      report.assertToBe(false, results[0].isError, "pstack_models isError");
      report.assertToContain(results[0].content, "mock (mock)", "provider line");
      report.assertToContain(results[0].content, "mock-model", "model line");
      report.assertToBe(false, results[1].isError, "pstack_roles isError");

      const workflow = await libWorkflow();
      const manifest = workflow.ROLE_MANIFEST as Array<{ key: string }>;
      report.assertToBe(9, manifest.length, "manifest role count");
      for (const role of manifest) {
        report.assertToContain(
          results[1].content,
          `- ${role.key} `,
          `pstack_roles names ${role.key}`
        );
      }

      const presets = await request<Array<Record<string, any>>>(
        `${baseUrl}/workflow/presets`
      );
      report.assertToBe(200, presets.status, "GET presets status");
      report.assertToEqual(
        ["poteto-agent", "comment-sicko", "readonly"],
        presets.body.map((preset) => preset.id),
        "preset ids"
      );

      const catalogue = await request<Record<string, any>>(
        `${baseUrl}/workflow/catalogue`
      );
      report.assertToBe(200, catalogue.status, "GET catalogue status");
      report.assertToBe(
        "mock",
        catalogue.body.providers?.[0]?.provider,
        "catalogue provider"
      );
      report.assertToBe(
        "mock-model",
        catalogue.body.providers?.[0]?.models?.[0]?.id,
        "catalogue model"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          tools: names,
          models: results[0].content,
          roles: results[1].content,
          presets: presets.body,
          catalogue: catalogue.body,
        },
      });
    }
  );
});
