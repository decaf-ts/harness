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
import { allPluginDirs, postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-theme-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-theme-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

interface RawResponse {
  status: number;
  contentType: string | null;
  text: string;
}

async function raw(url: string): Promise<RawResponse> {
  const response = await fetch(url);
  return {
    status: response.status,
    contentType: response.headers.get("content-type"),
    text: await response.text(),
  };
}

describe("harness server integration: plugin theme route and manifest id status", () => {
  const reporter = installReporter("integration-server-plugin-theme-status-id");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3537-theme-status-id" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      pluginDirs: allPluginDirs(),
      enabledPlugins: ["@decaf-ts/harness-creator", "@decaf-ts/harness-dummy"],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  void itReportsOnFailure(
    "STEP 1 - GET /plugins exposes the manifest id on every entry",
    async () => {
      const report = newReport();
      const response = await request<Array<Record<string, any>>>(
        `${baseUrl}/plugins`
      );
      report.assertToBe(200, response.status, "plugins status");
      for (const plugin of response.body) {
        report.assertToBe(
          "string",
          typeof plugin.id,
          `${plugin.name} exposes a string id`
        );
        report.assertToBe(
          true,
          typeof plugin.id === "string" && plugin.id.length > 0,
          `${plugin.name} id is non-empty`
        );
      }
      const creator = response.body.find(
        (entry) => entry.name === "@decaf-ts/harness-creator"
      );
      const dummy = response.body.find(
        (entry) => entry.name === "@decaf-ts/harness-dummy"
      );
      report.assertToBe("creator", creator?.id, "creator manifest id");
      report.assertToBe("dummy", dummy?.id, "dummy manifest id");
      await submitReport(reporter, report, {
        status: 200,
        data: { plugins: response.body },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - the creator theme is served as text/css by manifest id and package name",
    async () => {
      const report = newReport();
      const byId = await raw(`${baseUrl}/plugins/creator/theme/creator.css`);
      report.assertToBe(200, byId.status, "creator theme by manifest id");
      report.assertToContain(
        byId.contentType ?? "",
        "text/css",
        "creator theme content type"
      );
      report.assertToBeGreaterThan(0, byId.text.length, "creator theme body length");

      const byName = await raw(
        `${baseUrl}/plugins/${encodeURIComponent(
          "@decaf-ts/harness-creator"
        )}/theme/creator.css`
      );
      report.assertToBe(200, byName.status, "creator theme by package name");
      report.assertToContain(
        byName.contentType ?? "",
        "text/css",
        "creator theme by package name content type"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { byId, byName },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - missing files, disabled plugins, and path traversal all return 404",
    async () => {
      const report = newReport();

      const missing = await raw(`${baseUrl}/plugins/creator/theme/missing.css`);
      report.assertToBe(404, missing.status, "missing theme file is 404");

      const traversal = await raw(
        `${baseUrl}/plugins/creator/theme/..%2Fpackage.json`
      );
      report.assertToBe(404, traversal.status, "single-level traversal is 404");

      const deepTraversal = await raw(
        `${baseUrl}/plugins/creator/theme/..%2F..%2Fsrc%2Fserver%2Fbootstrap.ts`
      );
      report.assertToBe(404, deepTraversal.status, "deep traversal is 404");

      const dummyEnabled = await raw(
        `${baseUrl}/plugins/dummy/theme/dummy.css`
      );
      report.assertToBe(200, dummyEnabled.status, "dummy theme while enabled");

      const disabled = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(
          "@decaf-ts/harness-dummy"
        )}/disable`
      );
      report.assertToBe(201, disabled.status, "disable dummy plugin status");
      report.assertToBe(false, disabled.body?.enabled, "dummy plugin disabled");

      const dummyDisabled = await raw(
        `${baseUrl}/plugins/dummy/theme/dummy.css`
      );
      report.assertToBe(404, dummyDisabled.status, "disabled plugin theme is 404");

      const loader = await libService<Record<string, any>>("harness-plugins");
      report.assertToBeDefined(loader, "plugin loader service resolved");

      const reEnabled = await postJson<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(
          "@decaf-ts/harness-dummy"
        )}/enable`
      );
      report.assertToBe(201, reEnabled.status, "re-enable dummy plugin status");
      const dummyReEnabled = await raw(
        `${baseUrl}/plugins/dummy/theme/dummy.css`
      );
      report.assertToBe(200, dummyReEnabled.status, "dummy theme after re-enable");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          missing,
          traversal,
          deepTraversal,
          dummyEnabled,
          dummyDisabled,
          dummyReEnabled,
        },
      });
    }
  );
});
