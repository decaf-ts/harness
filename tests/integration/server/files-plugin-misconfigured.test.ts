import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync, writeFileSync } from "node:fs";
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
  FILES_PLUGIN,
} from "./files-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const scratchRoot = mkdtempSync(join(tmpdir(), "harness-files-misconfigured-"));
const unusableRoot = join(scratchRoot, "workspace-root-file");
writeFileSync(unusableRoot, "a regular file is not a workspace root", "utf8");

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = unusableRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: files search fails when the server has no usable workspace root", () => {
  const reporter = installReporter("integration-server-files-misconfigured");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2011-files-misconfigured" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [FILES_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(scratchRoot);
  });

  void itReportsOnFailure(
    "STEP 1 - GET /files/search fails with the workspace-root error while /files/settings still answers",
    async () => {
      const report = newReport();

      const status = (await server.loader.status()).find(
        (entry) => entry.name === FILES_PLUGIN
      );
      report.assertToBe(true, status?.enabled, "files plugin enabled");

      const settings = await request<Record<string, any>>(
        `${baseUrl}/files/settings`
      );
      report.assertToBe(200, settings.status, "GET /files/settings status");
      report.assertToBe(true, settings.body.enabled, "settings row available");

      const search = await request<Record<string, any>>(
        `${baseUrl}/files/search`
      );
      report.assertToBeGreaterThanOrEqual(
        500,
        search.status,
        "search without a usable workspace root is a server error"
      );
      report.assertToBe(
        500,
        search.body.status,
        "search answers with the server error envelope"
      );

      await submitReport(reporter, report, {
        status: search.status,
        data: { settings: settings.body, search: search.body },
      });
    }
  );
});
