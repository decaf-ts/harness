import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installFixtureModels } from "./fixtures/plugins/harness-fixture-plugin/models";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  FIXTURE_PLUGIN,
  PLUGIN_FIXTURES_ROOT,
  bootHarness,
  promptsOf,
  request,
  serverUrl,
  toolsOf,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

/**
 * The live-boot regression only configures plugins through the indexed env
 * form; the bootstrap call below deliberately omits `pluginRoots` and
 * `enabledPlugins` so the real env proxy is the only source of that config.
 */
const ALLOWED_ORIGIN = "https://env-indexed.example";

delete process.env.PLUGINS__ROOTS;
delete process.env.PLUGINS__ENABLED;
delete process.env.PLUGINS__DISABLED;
delete process.env.HARNESS__CORS__ORIGINS;
delete process.env.PLUGINS__ROOTS__0;
delete process.env.PLUGINS__ENABLED__0;
delete process.env.PLUGINS__DISABLED__0;
delete process.env.HARNESS__CORS__ORIGINS__0;

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-env-indexed-workspace-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-env-indexed-data-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-env-indexed-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__CORS__ORIGINS__0 = ALLOWED_ORIGIN;
process.env.PLUGINS__ROOTS__0 = PLUGIN_FIXTURES_ROOT;
process.env.PLUGINS__ENABLED__0 = FIXTURE_PLUGIN;

installFixtureModels();

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: indexed-form env plugin boot (SAA-1848 PoC regression)", () => {
  const reporter = installReporter("integration-server-env-indexed-plugin-boot");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: {
        adapter: "fs",
        root: dataRoot,
        alias: "saa-1871-env-indexed-boot",
      },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(dataRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - PLUGINS__ROOTS__0 plus PLUGINS__ENABLED__0 discover and activate the fixture plugin without constructor options",
    async () => {
      const report = newReport();
      const { env, envStringArray } = await import("../../../src/backend/core/config");

      const envRoots = envStringArray(env.plugins.roots);
      const envEnabled = envStringArray(env.plugins.enabled);
      report.assertToEqual(
        [PLUGIN_FIXTURES_ROOT],
        envRoots,
        "indexed plugin root observed by the env proxy"
      );
      report.assertToEqual(
        [FIXTURE_PLUGIN],
        envEnabled,
        "indexed plugin allowlist observed by the env proxy"
      );

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");
      const fixture = plugins.body.find(
        (plugin) => plugin.name === FIXTURE_PLUGIN
      );
      report.assertToBeDefined(fixture, "fixture plugin discovered");
      report.assertToBe(true, fixture?.enabled, "fixture plugin activated");
      report.assertToBe("1.2.3", fixture?.version, "fixture plugin version");

      const statuses = await server.loader.status();
      const loaderStatus = statuses.find(
        (status) => status.name === FIXTURE_PLUGIN
      );
      report.assertToBeDefined(loaderStatus, "loader reports the fixture plugin");
      report.assertToBe(
        true,
        loaderStatus?.enabled,
        "loader marks the fixture plugin enabled"
      );

      report.assertToBeDefined(
        toolsOf().get("fixture_echo"),
        "fixture plugin tool registered"
      );
      const assembled = await promptsOf().assemble({});
      report.assertToContain(
        assembled.system,
        "FIXTURE PROMPT SECTION",
        "fixture plugin prompt section registered"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { plugins: plugins.body, envRoots, envEnabled },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - HARNESS__CORS__ORIGINS__0 feeds the live CORS allowlist",
    async () => {
      const report = newReport();
      const { env, envStringArray } = await import("../../../src/backend/core/config");

      const origins = envStringArray(env.harness.cors.origins);
      report.assertToEqual(
        [ALLOWED_ORIGIN],
        origins,
        "indexed CORS origin observed by the env proxy"
      );

      const response = await fetch(`${baseUrl}/sessions`, {
        headers: { origin: ALLOWED_ORIGIN },
      });
      report.assertToBe(200, response.status, "sessions status with allowed origin");
      const allowOrigin = response.headers.get("access-control-allow-origin");
      report.assertToBe(
        ALLOWED_ORIGIN,
        allowOrigin,
        "live CORS response allows the indexed origin"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { origins, allowOrigin, status: response.status },
      });
    }
  );
});
