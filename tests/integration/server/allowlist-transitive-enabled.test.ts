import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installUnlistedModels } from "./fixtures/plugins/harness-fixture-plugin-unlisted/models";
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
  postJson,
  promptsOf,
  request,
  serverUrl,
  toolsOf,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-unlisted-enabled-workspace-")
);
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
installUnlistedModels();

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: allowlisted transitive plugin activates at boot", () => {
  const reporter = installReporter(
    "integration-server-allowlist-transitive-enabled"
  );
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1855-allowlist-enabled" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [UNLISTED_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - an allowlisted plugin activates at boot and exposes its tool, prompt, and model effects",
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
      report.assertToBe(true, unlisted?.enabled, "unlisted plugin active");
      report.assertToBe("0.9.0", unlisted?.version, "unlisted plugin version");
      report.assertToEqual(
        ["fixture-unlisted"],
        unlisted?.bundles,
        "unlisted plugin bundles"
      );
      report.assertToBe(
        "process",
        unlisted?.trustModel,
        "unlisted plugin trust model"
      );

      report.assertToBeDefined(
        toolsOf().get("unlisted_echo"),
        "unlisted tool registered"
      );
      const assembled = await promptsOf().assemble({});
      report.assertToContain(
        assembled.system,
        "UNLISTED PROMPT SECTION",
        "unlisted prompt present"
      );

      const created = await postJson<Record<string, any>>(
        `${baseUrl}/harness-unlisted-notes`,
        { id: "note-1", text: "activated by the boot allowlist" }
      );
      report.assertToBe(201, created.status, "unlisted model create status");
      report.assertToBe(
        "activated by the boot allowlist",
        created.body.text,
        "created note text"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { unlisted: unlisted ?? null, note: created.body },
      });
    }
  );
});
