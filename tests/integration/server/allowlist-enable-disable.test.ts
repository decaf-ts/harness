import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installFixtureModels } from "./fixtures/plugins/harness-fixture-plugin/models";
import { installUnlistedModels } from "./fixtures/plugins/harness-fixture-plugin-unlisted/models";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  EXTRA_PLUGIN,
  FIXTURE_PLUGIN,
  PLUGIN_FIXTURES_ROOT,
  UNLISTED_PLUGIN,
  bootHarness,
  promptsOf,
  request,
  serverUrl,
  toolsOf,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-allowlist-enable-")
);
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
installFixtureModels();
installUnlistedModels();

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

describe("harness server integration: allowlist boot plus explicit operator toggles", () => {
  const reporter = installReporter("integration-server-allowlist-enable");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-1855-allowlist-enable" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [FIXTURE_PLUGIN],
      disabledPlugins: [EXTRA_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - the allowlist boots the named plugin while a disabled plugin stays inactive until an explicit enable",
    async () => {
      const report = newReport();
      const boot = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, boot.status, "plugins status");
      const fixture = boot.body.find(
        (plugin) => plugin.name === FIXTURE_PLUGIN
      );
      const extra = boot.body.find((plugin) => plugin.name === EXTRA_PLUGIN);
      const unlisted = boot.body.find(
        (plugin) => plugin.name === UNLISTED_PLUGIN
      );
      report.assertToBe(true, fixture?.enabled, "allowlisted plugin active");
      report.assertToBe(false, extra?.enabled, "disabled plugin inactive");
      report.assertToBe(
        false,
        unlisted?.enabled,
        "non-allowlisted plugin inactive at boot"
      );
      report.assertToBeDefined(
        toolsOf().get("fixture_echo"),
        "allowlisted plugin tool present"
      );

      const bootPrompts = await promptsOf().assemble({});
      report.assertToBe(
        false,
        bootPrompts.system.includes("FIXTURE EXTRA SECTION"),
        "disabled plugin prompt absent"
      );

      const enabled = await request<Record<string, any>>(
        `${baseUrl}/plugins/${UNLISTED_PLUGIN}/enable`,
        { method: "POST" }
      );
      report.assertToBe(201, enabled.status, "explicit enable status");
      report.assertToBe(true, enabled.body.enabled, "non-allowlisted plugin enabled");
      report.assertToBeDefined(
        toolsOf().get("unlisted_echo"),
        "explicitly enabled plugin tool present"
      );
      const enabledPrompts = await promptsOf().assemble({});
      report.assertToContain(
        enabledPrompts.system,
        "UNLISTED PROMPT SECTION",
        "explicitly enabled plugin prompt present"
      );

      const disabled = await request<Record<string, any>>(
        `${baseUrl}/plugins/${UNLISTED_PLUGIN}/disable`,
        { method: "POST" }
      );
      report.assertToBe(201, disabled.status, "explicit disable status");
      report.assertToBe(false, disabled.body.enabled, "plugin disabled again");
      report.assertToBe(
        undefined,
        toolsOf().get("unlisted_echo"),
        "disabled plugin tool unwound"
      );
      const disabledPrompts = await promptsOf().assemble({});
      report.assertToBe(
        false,
        disabledPrompts.system.includes("UNLISTED PROMPT SECTION"),
        "disabled plugin prompt unwound"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          boot: boot.body,
          enabled: enabled.body,
          disabled: disabled.body,
        },
      });
    }
  );
});
