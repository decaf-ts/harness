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
import {
  PLUGIN_FIXTURES_ROOT,
  UNLISTED_PLUGIN,
  bootHarness,
  promptsOf,
  request,
  serverUrl,
  toolsOf,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-unlisted-workspace-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: unallowlisted transitive plugin stays inactive", () => {
  const reporter = installReporter("integration-server-allowlist-transitive");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1855-allowlist-transitive" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - a discovered plugin that is not allowlisted is inactive and contributes no tool, prompt, or model effects",
    async () => {
      const report = newReport();
      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");
      const unlisted = plugins.body.find(
        (plugin) => plugin.name === UNLISTED_PLUGIN
      );
      report.assertToBeDefined(unlisted, "unlisted plugin discovered");
      report.assertToBe(false, unlisted?.enabled, "unlisted plugin inactive");
      report.assertToBe(
        "process",
        unlisted?.trustModel,
        "unlisted plugin trust model"
      );
      report.assertToBe(undefined, unlisted?.error, "unlisted plugin has no error");

      report.assertToBe(
        undefined,
        toolsOf().get("unlisted_echo"),
        "unlisted tool absent"
      );
      const assembled = await promptsOf().assemble({});
      report.assertToBe(
        false,
        assembled.system.includes("UNLISTED PROMPT SECTION"),
        "unlisted prompt absent"
      );

      const route = await request(`${baseUrl}/harness-unlisted-notes`);
      report.assertToBe(404, route.status, "unlisted model route absent");

      await submitReport(reporter, report, {
        status: 200,
        data: { unlisted: unlisted ?? null, routeStatus: route.status },
      });
    }
  );
});
