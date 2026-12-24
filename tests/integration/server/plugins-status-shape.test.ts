import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  HarnessBootstrapOptions,
  HarnessServer,
} from "../../../src/backend/server/bootstrap";
import type { PluginStatus } from "../../../src/backend/plugins/types";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  BROKEN_BUNDLE_PLUGIN,
  BROKEN_MANIFEST_PLUGIN,
  EXTRA_PLUGIN,
  PLUGIN_FIXTURES_ROOT,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { afterAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-status-shape-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-status-shape-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

const createdRoots: string[] = [];

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

async function coldBoot(
  options: HarnessBootstrapOptions
): Promise<HarnessServer> {
  resetHarnessProcessState();
  vi.resetModules();
  const { bootstrapHarnessServer } = await import(
    "../../../src/backend/server/bootstrap"
  );
  const server = await bootstrapHarnessServer(options);
  return server.listen();
}

/**
 * Builds an isolated plugin root containing copies of the named fixtures so a
 * test can delete a package directory without touching the tracked fixtures.
 */
function pluginRootWith(...names: string[]): string {
  const root = mkdtempSync(join(tmpdir(), "harness-status-plugins-"));
  createdRoots.push(root);
  for (const name of names) {
    cpSync(join(PLUGIN_FIXTURES_ROOT, name), join(root, name), {
      recursive: true,
    });
  }
  return root;
}

function bootOptions(
  alias: string,
  pluginRoots: string[],
  overrides: Partial<HarnessBootstrapOptions> = {}
): HarnessBootstrapOptions {
  return {
    persistence: { adapter: "ram", alias },
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots,
    enabledPlugins: [],
    ...overrides,
  };
}

describe("harness server integration: GET /plugins shape and stale pruning", () => {
  const reporter = installReporter("integration-server-plugins-status-shape");

  afterAll(async () => {
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    for (const root of createdRoots) await removeDir(root);
  });

  void itReportsOnFailure(
    "STEP 1 - every plugin entry reports name/version/enabled/trustModel and broken fixtures carry a PluginLoadError",
    async () => {
      const report = newReport();
      const root = pluginRootWith(
        BROKEN_MANIFEST_PLUGIN,
        BROKEN_BUNDLE_PLUGIN,
        EXTRA_PLUGIN
      );
      const server = await coldBoot(
        bootOptions("saa-3212-status-shape", [root], {
          enabledPlugins: [BROKEN_MANIFEST_PLUGIN, BROKEN_BUNDLE_PLUGIN],
        })
      );
      const baseUrl = serverUrl(server);
      try {
        const response = await request<PluginStatus[]>(`${baseUrl}/plugins`);
        report.assertToBe(200, response.status, "plugins status");
        report.assertToBe(
          true,
          Array.isArray(response.body),
          "plugins response is an array"
        );

        for (const plugin of response.body) {
          report.assertToBe(
            "string",
            typeof plugin.name,
            `${String(plugin.name)} name is a string`
          );
          report.assertToBe(
            true,
            typeof plugin.name === "string" && plugin.name.length > 0,
            `${String(plugin.name)} name is non-empty`
          );
          report.assertToBe(
            "string",
            typeof plugin.version,
            `${String(plugin.name)} version is a string`
          );
          report.assertToBe(
            "boolean",
            typeof plugin.enabled,
            `${String(plugin.name)} enabled is a boolean`
          );
          report.assertToBe(
            "process",
            plugin.trustModel,
            `${String(plugin.name)} trust model is process`
          );
        }

        const broken = response.body.filter((plugin) =>
          [BROKEN_MANIFEST_PLUGIN, BROKEN_BUNDLE_PLUGIN].includes(plugin.name)
        );
        report.assertToBe(2, broken.length, "broken plugins discovered");
        for (const plugin of broken) {
          report.assertToBe(false, plugin.enabled, `${plugin.name} disabled`);
          report.assertToBe(
            "string",
            typeof plugin.error,
            `${plugin.name} carries an error string`
          );
          report.assertToContain(
            plugin.error,
            "PluginLoadError",
            `${plugin.name} error names PluginLoadError`
          );
        }

        const healthy = response.body.find(
          (plugin) => plugin.name === EXTRA_PLUGIN
        );
        report.assertToBeDefined(healthy, "healthy plugin discovered");
        report.assertToBe(false, healthy?.enabled, "healthy plugin disabled");
        report.assertToBe(
          undefined,
          healthy?.error,
          "healthy plugin omits the optional error field"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { plugins: response.body },
        });
      } finally {
        await server.close();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 2 - a disabled plugin whose directory vanishes is pruned from GET /plugins",
    async () => {
      const report = newReport();
      const root = pluginRootWith(EXTRA_PLUGIN);
      const pluginDirectory = join(root, EXTRA_PLUGIN);
      const server = await coldBoot(
        bootOptions("saa-3212-status-prune-disabled", [root])
      );
      const baseUrl = serverUrl(server);
      try {
        const before = await request<PluginStatus[]>(`${baseUrl}/plugins`);
        report.assertToBe(200, before.status, "plugins status before prune");
        report.assertToBeDefined(
          before.body.find((plugin) => plugin.name === EXTRA_PLUGIN),
          "plugin discovered before the directory is removed"
        );

        rmSync(pluginDirectory, { recursive: true, force: true });

        const after = await request<PluginStatus[]>(`${baseUrl}/plugins`);
        report.assertToBe(200, after.status, "plugins status after prune");
        report.assertToBe(
          undefined,
          after.body.find((plugin) => plugin.name === EXTRA_PLUGIN),
          "vanished disabled plugin is no longer listed"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { before: before.body, after: after.body },
        });
      } finally {
        await server.close();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 3 - an enabled plugin whose directory vanishes is pruned without throwing",
    async () => {
      const report = newReport();
      const root = pluginRootWith(EXTRA_PLUGIN);
      const pluginDirectory = join(root, EXTRA_PLUGIN);
      const server = await coldBoot(
        bootOptions("saa-3212-status-prune-enabled", [root], {
          enabledPlugins: [EXTRA_PLUGIN],
        })
      );
      const baseUrl = serverUrl(server);
      try {
        const before = await request<PluginStatus[]>(`${baseUrl}/plugins`);
        report.assertToBe(200, before.status, "plugins status before prune");
        const enabled = before.body.find(
          (plugin) => plugin.name === EXTRA_PLUGIN
        );
        report.assertToBe(true, enabled?.enabled, "plugin enabled before prune");

        rmSync(pluginDirectory, { recursive: true, force: true });

        const after = await request<PluginStatus[]>(`${baseUrl}/plugins`);
        report.assertToBe(
          200,
          after.status,
          "GET /plugins still succeeds after pruning an enabled plugin"
        );
        report.assertToBe(
          undefined,
          after.body.find((plugin) => plugin.name === EXTRA_PLUGIN),
          "vanished enabled plugin is no longer listed"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: { before: before.body, after: after.body },
        });
      } finally {
        await server.close();
      }
    }
  );
});
