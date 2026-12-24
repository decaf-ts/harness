import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  HarnessBootstrapOptions,
  HarnessServer,
} from "../../../src/backend/server/bootstrap";
import type { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type { PluginStatus } from "../../../src/backend/plugins/types";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  FIXTURE_PLUGIN,
  PLUGIN_FIXTURES_ROOT,
  UNLISTED_PLUGIN,
  postJson,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { afterAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-toggle-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-toggle-home-"));
const patchDirectory = mkdtempSync(join(tmpdir(), "harness-toggle-patch-"));
const patchPath = join(patchDirectory, "harness.patch.json");

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

const MANAGED_PLUGIN_ENV = Object.keys(process.env).filter((key) =>
  /^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)
);
const previousPluginEnv = new Map(
  MANAGED_PLUGIN_ENV.map((key) => [key, process.env[key]])
);
for (const key of MANAGED_PLUGIN_ENV) delete process.env[key];

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

/**
 * Boots a genuinely cold harness: clears the live service instances and the
 * adapter and repository caches, then resets the module registry so the decaf
 * `Service` registry (and therefore the `PluginLoaderService` singleton) is
 * recreated, exactly like a process restart. That is what makes a patch-file
 * round trip meaningful instead of reading leftover in-memory state.
 */
async function coldBoot(
  options: HarnessBootstrapOptions
): Promise<HarnessServer> {
  resetHarnessProcessState();
  vi.resetModules();
  const [fixtureModels, unlistedModels] = await Promise.all([
    import("./fixtures/plugins/harness-fixture-plugin/models"),
    import("./fixtures/plugins/harness-fixture-plugin-unlisted/models"),
  ]);
  fixtureModels.installFixtureModels();
  unlistedModels.installUnlistedModels();
  const { bootstrapHarnessServer } = await import(
    "../../../src/backend/server/bootstrap"
  );
  const server = await bootstrapHarnessServer(options);
  return server.listen();
}

/** The live loader from the current (post-reset) module registry. */
async function currentLoader(): Promise<PluginLoaderService> {
  const { Service } = await import("@decaf-ts/core");
  return Service.get<PluginLoaderService>("harness-plugins");
}

/** Names of the tools registered in the current module registry. */
async function currentToolNames(): Promise<string[]> {
  const { Service } = await import("@decaf-ts/core");
  const registry = Service.get<{ list(): Array<{ name: string }> }>(
    "harness-tools"
  );
  return registry.list().map((tool) => tool.name);
}

function readPatch(): Record<string, any> {
  return JSON.parse(readFileSync(patchPath, "utf8"));
}

function patchList(patch: Record<string, any>, key: "enable" | "disable") {
  return (patch.plugins?.[key] ?? []) as string[];
}

function bootOptions(
  alias: string,
  overrides: Partial<HarnessBootstrapOptions> = {}
): HarnessBootstrapOptions {
  return {
    persistence: { adapter: "ram", alias },
    port: 0,
    host: "127.0.0.1",
    patchPath,
    pluginRoots: [PLUGIN_FIXTURES_ROOT],
    enabledPlugins: [],
    ...overrides,
  };
}

describe("harness server integration: plugin toggle persistence across a cold reboot", () => {
  const reporter = installReporter("integration-server-plugins-toggle-persistence");

  afterAll(async () => {
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    await removeDir(patchDirectory);
    for (const key of MANAGED_PLUGIN_ENV) delete process.env[key];
    for (const [key, value] of previousPluginEnv) {
      if (value !== undefined) process.env[key] = value;
    }
  });

  void itReportsOnFailure(
    "STEP 1 - an HTTP enable persists to the patch overlay and activates the plugin effects",
    async () => {
      const report = newReport();
      const server = await coldBoot(bootOptions("saa-3212-toggle-a"));
      const baseUrl = serverUrl(server);
      try {
        const before = await request<PluginStatus[]>(`${baseUrl}/plugins`);
        report.assertToBe(200, before.status, "plugins status before enable");
        const initial = before.body.find(
          (plugin) => plugin.name === FIXTURE_PLUGIN
        );
        report.assertToBeDefined(initial, "fixture plugin discovered");
        report.assertToBe(false, initial?.enabled, "fixture plugin disabled at boot");
        report.assertToBe(
          false,
          (await currentToolNames()).includes("fixture_echo"),
          "fixture tool absent before enable"
        );

        const enabled = await request<PluginStatus>(
          `${baseUrl}/plugins/${encodeURIComponent(FIXTURE_PLUGIN)}/enable`,
          { method: "POST" }
        );
        report.assertToBe(201, enabled.status, "enable status");
        report.assertToBe(true, enabled.body.enabled, "enable reports enabled");

        const snapshot = (await currentLoader()).configSnapshot();
        report.assertToContain(
          snapshot.enabled,
          FIXTURE_PLUGIN,
          "configSnapshot enabled contains the plugin"
        );
        report.assertToBe(
          false,
          snapshot.disabled.includes(FIXTURE_PLUGIN),
          "configSnapshot disabled does not contain the plugin"
        );
        report.assertToBe(
          false,
          snapshot.enabled.includes(FIXTURE_PLUGIN) &&
            snapshot.disabled.includes(FIXTURE_PLUGIN),
          "plugin never appears in both in-memory lists"
        );
        report.assertToBe(
          true,
          (await currentToolNames()).includes("fixture_echo"),
          "fixture tool active after enable"
        );

        const patch = readPatch();
        report.assertToContain(
          patchList(patch, "enable"),
          FIXTURE_PLUGIN,
          "patch plugins.enable contains the plugin"
        );
        report.assertToBe(
          false,
          patchList(patch, "disable").includes(FIXTURE_PLUGIN),
          "patch plugins.disable does not contain the plugin"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { enabled: enabled.body, snapshot, patch },
        });
      } finally {
        await server.close();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a cold reboot with no explicit allowlist reads the persisted enable, then a disable persists the inverse",
    async () => {
      const report = newReport();
      const server = await coldBoot(
        bootOptions("saa-3212-toggle-b", { enabledPlugins: undefined })
      );
      const baseUrl = serverUrl(server);
      try {
        const booted = await request<PluginStatus[]>(`${baseUrl}/plugins`);
        report.assertToBe(200, booted.status, "plugins status after reboot");
        const fixture = booted.body.find(
          (plugin) => plugin.name === FIXTURE_PLUGIN
        );
        report.assertToBe(true, fixture?.enabled, "plugin enabled survived reboot");

        const created = await postJson<Record<string, any>>(
          `${baseUrl}/harness-fixture-widgets`,
          { id: "widget-toggle-cold", label: "Cold reboot widget" }
        );
        report.assertToBe(
          201,
          created.status,
          "plugin model route mounted from the persisted enable"
        );

        const disabled = await request<PluginStatus>(
          `${baseUrl}/plugins/${encodeURIComponent(FIXTURE_PLUGIN)}/disable`,
          { method: "POST" }
        );
        report.assertToBe(201, disabled.status, "disable status");
        report.assertToBe(false, disabled.body.enabled, "disable reports disabled");

        const afterDisable = (await currentLoader()).configSnapshot();
        report.assertToContain(
          afterDisable.disabled,
          FIXTURE_PLUGIN,
          "configSnapshot disabled contains the plugin"
        );
        report.assertToBe(
          false,
          afterDisable.enabled.includes(FIXTURE_PLUGIN),
          "configSnapshot enabled no longer contains the plugin"
        );
        report.assertToBe(
          false,
          afterDisable.enabled.includes(FIXTURE_PLUGIN) &&
            afterDisable.disabled.includes(FIXTURE_PLUGIN),
          "plugin never appears in both in-memory lists after disable"
        );

        const patch = readPatch();
        report.assertToContain(
          patchList(patch, "disable"),
          FIXTURE_PLUGIN,
          "patch plugins.disable contains the plugin"
        );
        report.assertToBe(
          false,
          patchList(patch, "enable").includes(FIXTURE_PLUGIN),
          "patch plugins.enable no longer contains the plugin"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { disabled: disabled.body, afterDisable, patch },
        });
      } finally {
        await server.close();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 3 - a second cold reboot reads the persisted disable and leaves the plugin inactive",
    async () => {
      const report = newReport();
      const server = await coldBoot(
        bootOptions("saa-3212-toggle-c", { enabledPlugins: undefined })
      );
      const baseUrl = serverUrl(server);
      try {
        const booted = await request<PluginStatus[]>(`${baseUrl}/plugins`);
        report.assertToBe(200, booted.status, "plugins status after second reboot");
        const fixture = booted.body.find(
          (plugin) => plugin.name === FIXTURE_PLUGIN
        );
        report.assertToBeDefined(fixture, "plugin still discovered");
        report.assertToBe(
          false,
          fixture?.enabled,
          "plugin disabled survived the second reboot"
        );
        report.assertToBe(
          false,
          (await currentToolNames()).includes("fixture_echo"),
          "fixture tool absent after the persisted disable"
        );

        const created = await postJson<Record<string, any>>(
          `${baseUrl}/harness-fixture-widgets`,
          { id: "widget-toggle-cold-2", label: "Should be absent" }
        );
        report.assertToBe(
          404,
          created.status,
          "plugin model route not mounted while the plugin is disabled"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { fixture: fixture ?? null, created: created.status },
        });
      } finally {
        await server.close();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 4 - a plugin named in both the boot allowlist and the kill-switch stays inactive (disabled wins)",
    async () => {
      const report = newReport();
      const server = await coldBoot(
        bootOptions("saa-3212-toggle-precedence", {
          patchPath: false,
          enabledPlugins: [UNLISTED_PLUGIN],
          disabledPlugins: [UNLISTED_PLUGIN],
        })
      );
      const baseUrl = serverUrl(server);
      try {
        const booted = await request<PluginStatus[]>(`${baseUrl}/plugins`);
        report.assertToBe(200, booted.status, "plugins status");
        const unlisted = booted.body.find(
          (plugin) => plugin.name === UNLISTED_PLUGIN
        );
        report.assertToBeDefined(unlisted, "both-lists plugin discovered");
        report.assertToBe(
          false,
          unlisted?.enabled,
          "disabled wins over the boot allowlist"
        );
        report.assertToBe(
          false,
          (await currentLoader()).isAllowlisted(UNLISTED_PLUGIN),
          "both-lists plugin is not allowlisted"
        );
        report.assertToBe(
          false,
          (await currentToolNames()).includes("unlisted_echo"),
          "both-lists plugin effect stays unwound"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { unlisted: unlisted ?? null },
        });
      } finally {
        await server.close();
      }
    }
  );
});
