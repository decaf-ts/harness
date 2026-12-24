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
const base = mkdtempSync(join(tmpdir(), "harness-npm-mode-boot-"));
const npmRoot = join(base, "node_modules");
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

mkdirSync(npmRoot, { recursive: true });
mkdirSync(workspaceRoot, { recursive: true });
writeCreatorPackage(npmRoot);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: npm-module plugin loading mode", () => {
  const reporter = installReporter("integration-server-plugin-loading-npm");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-4565-npm-mode" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [npmRoot],
      pluginLoadingMode: "npm",
      pluginDirs: [],
      enabledPlugins: [CREATOR_PLUGIN],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(base);
  });

  void itReportsOnFailure(
    "STEP 1 - npm mode boots the creator plugin and registers its bundles",
    async () => {
      const report = newReport();
      const statuses = await server.loader.status();
      const creator = statuses.find((entry) => entry.name === CREATOR_PLUGIN);

      report.assertToBe("npm", server.loader.loadingMode, "boot loading mode");
      report.assertToBeDefined(creator, "creator discovered");
      report.assertToBe("npm", creator?.loadingMode, "creator discovered in npm mode");
      report.assertToBe(true, creator?.enabled, "creator enabled in npm mode");
      report.assertToBe(undefined, creator?.error, "creator has no boot error");
      report.assertToBe(
        1,
        (creator?.bundles ?? []).length,
        "creator bundle registered in npm mode"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { loadingMode: server.loader.loadingMode, creator },
      });
    }
  );
});
