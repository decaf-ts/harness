import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const CREATOR_PLUGIN = "@decaf-ts/harness-creator";
const base = mkdtempSync(join(tmpdir(), "harness-source-mode-boot-"));
const sourceRoot = join(base, "plugins");
const emptyNpmRoot = join(base, "node_modules");
const workspaceRoot = join(base, "workspace");

function writeCreatorPackage(root: string): void {
  const directory = join(root, "@decaf-ts", "harness-creator");
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name: CREATOR_PLUGIN,
        version: "0.0.0-fixture",
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: "creator",
            capabilities: ["skills"],
            entry: "./index.mjs",
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  writeFileSync(
    join(directory, "index.mjs"),
    'export const bundles = [{ name: "creator", register() {} }];\n',
    "utf8"
  );
}

mkdirSync(emptyNpmRoot, { recursive: true });
mkdirSync(workspaceRoot, { recursive: true });
writeCreatorPackage(sourceRoot);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: compiled-source plugin loading mode", () => {
  const reporter = installReporter("integration-server-plugin-loading-source");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-4565-source-mode" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [emptyNpmRoot],
      pluginSourceRoots: [sourceRoot],
      pluginLoadingMode: "source",
      pluginDirs: [],
      enabledPlugins: [CREATOR_PLUGIN],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(base);
  });

  void itReportsOnFailure(
    "STEP 1 - source mode loads the plugin in place and creator mode is available",
    async () => {
      const report = newReport();
      const statuses = await server.loader.status();
      const creator = statuses.find((entry) => entry.name === CREATOR_PLUGIN);

      report.assertToBe("source", server.loader.loadingMode, "boot loading mode");
      report.assertToBeDefined(creator, "creator discovered");
      report.assertToBe("source", creator?.loadingMode, "creator loaded in source mode");
      report.assertToBe(true, creator?.enabled, "creator enabled in source mode");
      report.assertToBe(undefined, creator?.error, "creator has no error");
      report.assertToContain(
        creator?.bundles ?? [],
        "creator",
        "creator bundle registered in source mode"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { loadingMode: server.loader.loadingMode, creator },
      });
    }
  );
});
