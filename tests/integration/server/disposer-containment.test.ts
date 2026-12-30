import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PluginLoadError } from "../../../src/shared/errors";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  PARTIAL_BROKEN_BUNDLE_PLUGIN,
  PLUGIN_FIXTURES_ROOT,
  bootHarness,
  promptsOf,
  request,
  serverUrl,
  toolsOf,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-disposer-containment-")
);
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: partial registration failure unwinds in-flight effects", () => {
  const reporter = installReporter("integration-server-disposer-containment");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1855-disposer-containment" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [PARTIAL_BROKEN_BUNDLE_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - an allowlisted boot attempt fails with PluginLoadError and leaves no tool or prompt effect behind",
    async () => {
      const report = newReport();
      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");
      const partial = plugins.body.find(
        (plugin) => plugin.name === PARTIAL_BROKEN_BUNDLE_PLUGIN
      );
      report.assertToBeDefined(partial, "partial broken plugin discovered");
      report.assertToBe(false, partial?.enabled, "partial broken plugin disabled");
      report.assertToContain(
        partial?.error,
        "PluginLoadError",
        "partial broken plugin error"
      );

      report.assertToBe(
        undefined,
        toolsOf().get("partial_leak_tool"),
        "in-flight tool unwound after boot activation failure"
      );
      let assembled = await promptsOf().assemble({});
      report.assertToBe(
        false,
        assembled.system.includes("PARTIAL LEAK PROMPT SECTION"),
        "in-flight prompt unwound after boot activation failure"
      );

      let thrown: unknown;
      try {
        await server.loader.activate(PARTIAL_BROKEN_BUNDLE_PLUGIN);
      } catch (error) {
        thrown = error;
      }
      report.assertToBeDefined(thrown, "explicit activate rejected");
      report.assertToBe(
        true,
        thrown instanceof PluginLoadError,
        "explicit activate rejection is a PluginLoadError"
      );

      report.assertToBe(
        undefined,
        toolsOf().get("partial_leak_tool"),
        "in-flight tool unwound after explicit activation failure"
      );
      assembled = await promptsOf().assemble({});
      report.assertToBe(
        false,
        assembled.system.includes("PARTIAL LEAK PROMPT SECTION"),
        "in-flight prompt unwound after explicit activation failure"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { partial: partial ?? null, thrown: String(thrown) },
      });
    }
  );
});
