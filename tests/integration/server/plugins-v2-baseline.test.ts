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
import { bootHarnessFromLib } from "./terminal-server-support";
import {
  EXISTING_PLUGINS,
  type CatalogBody,
} from "./plugins-v2-support";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-plugins-v2-baseline-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-plugins-v2-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

jest.setTimeout(90000);

describe("harness server integration: plugin loader v2 baseline parity", () => {
  const reporter = installReporter("integration-server-plugins-v2-baseline");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2220-plugins-v2-baseline" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: EXISTING_PLUGINS,
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - all six legacy-bundle plugins still activate through loader v2 and leave the catalog empty",
    async () => {
      const report = newReport();

      const plugins = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, plugins.status, "plugins status");

      for (const name of EXISTING_PLUGINS) {
        const status = (await server.loader.status()).find(
          (entry) => entry.name === name
        );
        report.assertToBeDefined(status, `${name} discovered`);
        report.assertToBe(true, status?.enabled, `${name} enabled`);
        report.assertToBe(
          undefined,
          status?.error,
          `${name} has no activation error`
        );

        const listed = plugins.body.find((entry) => entry.name === name);
        report.assertToBe(true, listed?.enabled, `${name} listed as enabled`);
        report.assertToBe(
          "process",
          listed?.trustModel,
          `${name} reports process trust`
        );
      }

      const catalog = await request<CatalogBody>(
        `${baseUrl}/plugins/ui-contributions`
      );
      report.assertToBe(200, catalog.status, "catalog status");
      report.assertToBe(0, catalog.body.catalogRevision, "catalog revision");
      report.assertToEqual([], catalog.body.panels, "no panel contributions");
      report.assertToEqual([], catalog.body.pages, "no page contributions");
      report.assertToEqual([], catalog.body.flow, "no flow contributions");
      report.assertToEqual([], catalog.body.theme, "no theme contributions");
      report.assertToEqual([], catalog.body.locales, "no locale contributions");

      await submitReport(reporter, report, {
        status: 200,
        data: { catalog: catalog.body, plugins: plugins.body },
      });
    }
  );
});
