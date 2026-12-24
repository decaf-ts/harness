import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { randomUUID } from "node:crypto";
import { access, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { PluginManagementError } from "../../../src/shared/errors";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
} from "../core/tools/support";
import {
  backupSnapshots,
  createWp4Harness,
  runWp4Tool,
  snapshotDigests,
  stagingDirectories,
  writeCorruptPluginSource,
  writeWp4ToolPlugin,
  type CorruptPackageKind,
} from "./wp4-support";
import { describe, beforeEach, afterEach } from "vitest";

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

describe("plugin transactional update rollback (WP4.2)", () => {
  const reporter = installReporter("unit-plugin-update-rollback");
  let base: string;

  beforeEach(async () => {
    base = await tempDir("harness-wp4-rollback-");
  });

  afterEach(async () => {
    await removeDir(base);
  });

  async function setupHarness(): Promise<{
    harness: ReturnType<typeof createWp4Harness>;
    installRoot: string;
    sourceRoot: string;
  }> {
    const installRoot = join(base, "plugins");
    const sourceRoot = join(base, "source");
    await mkdir(installRoot, { recursive: true });
    await mkdir(sourceRoot, { recursive: true });
    return {
      harness: createWp4Harness(installRoot),
      installRoot,
      sourceRoot,
    };
  }

  void itReportsOnFailure(
    "STEP 1 - failed enabled update rolls back to v1, restores the working tool, removes v2 files and discards the backup",
    async () => {
      const report = newReport();
      const { harness, installRoot, sourceRoot } = await setupHarness();
      const name = "wp4-rollback-enabled";
      const failureMessage = "wp4-v2-register-failure";
      const markerKey = `__wp4EnabledFail_${randomUUID()}`;
      const source = join(sourceRoot, name);
      const target = join(installRoot, name);
      const toolV1 = "wp4_rollback_v1_tool";
      const toolV2 = "wp4_rollback_v2_tool";

      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "1.0.0",
        format: "esm",
        nestedValue: "rollback-v1",
        toolName: toolV1,
      });
      await harness.loader.install(source);
      await harness.loader.enable(name);
      report.assertToBe(
        "tool-output-rollback-v1",
        await runWp4Tool(harness.tools, toolV1, base),
        "v1 tool works before update"
      );
      const snapshotsBefore = await snapshotDigests(installRoot, name);
      report.assertToBe(1, snapshotsBefore.length, "one v1 snapshot");

      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "2.0.0",
        format: "esm",
        nestedValue: "rollback-v2",
        toolName: toolV2,
        failureMessage,
        markerKey,
        extraFile: { name: "v2-marker.txt", content: "v2 only" },
      });

      let thrown: unknown;
      try {
        await harness.loader.update(name);
      } catch (error: unknown) {
        thrown = error;
      }
      delete (globalThis as Record<string, any>)[markerKey];

      report.assertToBeDefined(thrown, "update rejected");
      report.assertToBe(
        true,
        thrown instanceof PluginManagementError,
        "rejection is PluginManagementError"
      );
      const failure = thrown as PluginManagementError;
      report.assertToContain(
        String(failure),
        failureMessage,
        "error carries the original register failure"
      );
      report.assertToContain(
        String(failure),
        "restored previous version 1.0.0",
        "error reports the restored version"
      );
      report.assertToBeDefined(
        failure.originalError,
        "originalError field populated"
      );
      report.assertToContain(
        String(failure.originalError),
        failureMessage,
        "originalError preserves the register failure"
      );
      report.assertToBe(
        undefined,
        failure.restoreError,
        "restoreError empty when rollback succeeded"
      );

      const status = (await harness.loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe("1.0.0", status?.version, "status restored to v1");
      report.assertToBe(true, status?.enabled, "status enabled restored");
      report.assertToBe("active", status?.state, "status active");
      report.assertToBe(undefined, status?.error, "status error cleared");
      report.assertToBe(
        true,
        harness.tools.has(toolV1),
        "v1 tool re-registered after rollback"
      );
      report.assertToBe(
        false,
        harness.tools.has(toolV2),
        "v2 tool never registered"
      );
      report.assertToBe(
        "tool-output-rollback-v1",
        await runWp4Tool(harness.tools, toolV1, base),
        "v1 tool works after rollback"
      );

      const restoredManifest = JSON.parse(
        await readFile(join(target, "package.json"), "utf8")
      );
      report.assertToBe(
        "1.0.0",
        restoredManifest.version,
        "installed package tree restored to v1"
      );
      report.assertToBe(
        false,
        await pathExists(join(target, "v2-marker.txt")),
        "v2 files removed from plugin directory"
      );
      report.assertToEqual(
        [],
        await backupSnapshots(installRoot, name),
        "backup snapshot cleaned after rollback"
      );
      report.assertToEqual(
        snapshotsBefore,
        await snapshotDigests(installRoot, name),
        "failed v2 module snapshot removed"
      );
      report.assertToEqual(
        [],
        await stagingDirectories(installRoot),
        "no staging directory left behind"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { failure: String(failure), status, restoredManifest },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - update while the plugin is disabled installs v2 without activating or running register",
    async () => {
      const report = newReport();
      const { harness, installRoot, sourceRoot } = await setupHarness();
      const name = "wp4-rollback-disabled";
      const failureMessage = "wp4-v2-disabled-register-failure";
      const markerKey = `__wp4DisabledRegister_${randomUUID()}`;
      const source = join(sourceRoot, name);
      const target = join(installRoot, name);
      const toolV1 = "wp4_rollback_disabled_v1_tool";
      const toolV2 = "wp4_rollback_disabled_v2_tool";

      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "1.0.0",
        format: "esm",
        nestedValue: "disabled-v1",
        toolName: toolV1,
      });
      await harness.loader.install(source);
      const enabled = await harness.loader.enable(name);
      report.assertToBe(true, enabled.enabled, "v1 enabled before disabling");
      const disabled = await harness.loader.disable(name);
      report.assertToBe(false, disabled.enabled, "v1 disabled before update");
      report.assertToBe(
        false,
        harness.tools.has(toolV1),
        "v1 tool unwound while disabled"
      );

      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "2.0.0",
        format: "esm",
        nestedValue: "disabled-v2",
        toolName: toolV2,
        failureMessage,
        markerKey,
        extraFile: { name: "v2-marker.txt", content: "v2 only" },
      });

      let thrown: unknown;
      try {
        await harness.loader.update(name);
      } catch (error: unknown) {
        thrown = error;
      }
      const markerValue = (globalThis as Record<string, any>)[markerKey];
      delete (globalThis as Record<string, any>)[markerKey];

      report.assertToBe(
        undefined,
        thrown,
        "disabled update succeeds without executing the v2 register failure"
      );
      report.assertToBe(
        undefined,
        markerValue,
        "disabled v2 register body never executed"
      );

      const status = (await harness.loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe("2.0.0", status?.version, "v2 installed");
      report.assertToBe(false, status?.enabled, "plugin remains disabled");
      report.assertToBe("inactive", status?.state, "state remains inactive");
      report.assertToBe(undefined, status?.error, "status error cleared");
      report.assertToBe(
        false,
        harness.tools.has(toolV1),
        "v1 tool stays unwound"
      );
      report.assertToBe(
        false,
        harness.tools.has(toolV2),
        "v2 tool never registered"
      );

      const installedManifest = JSON.parse(
        await readFile(join(target, "package.json"), "utf8")
      );
      report.assertToBe(
        "2.0.0",
        installedManifest.version,
        "installed package tree updated to v2"
      );
      report.assertToBe(
        true,
        await pathExists(join(target, "v2-marker.txt")),
        "v2 files installed"
      );
      report.assertToEqual(
        [],
        await backupSnapshots(installRoot, name),
        "backup snapshot cleaned after update"
      );
      report.assertToEqual(
        [],
        await stagingDirectories(installRoot),
        "no staging directory left behind"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { status, installedManifest },
      });
    }
  );

  const corruptKinds: CorruptPackageKind[] = [
    "malformed-json",
    "missing-manifest",
  ];
  for (const kind of corruptKinds) {
    for (const enabledBefore of [true, false]) {
      void itReportsOnFailure(
        `STEP 3 - ${kind} placement failure restores v1 when plugin was ${
          enabledBefore ? "enabled" : "disabled"
        }`,
        async () => {
          const report = newReport();
          const { harness, installRoot, sourceRoot } = await setupHarness();
          const name = `wp4-corrupt-${kind}-${
            enabledBefore ? "enabled" : "disabled"
          }`;
          const source = join(sourceRoot, name);
          const target = join(installRoot, name);
          const toolV1 = `wp4_${kind}_${enabledBefore ? "on" : "off"}_tool`;

          await writeWp4ToolPlugin(sourceRoot, name, {
            version: "1.0.0",
            format: "esm",
            nestedValue: "corrupt-v1",
            toolName: toolV1,
          });
          await harness.loader.install(source);
          if (enabledBefore) {
            const enabled = await harness.loader.enable(name);
            report.assertToBe(true, enabled.enabled, "v1 enabled before update");
            report.assertToBe(
              "tool-output-corrupt-v1",
              await runWp4Tool(harness.tools, toolV1, base),
              "v1 tool works before corrupt update"
            );
          }
          const snapshotsBefore = await snapshotDigests(installRoot, name);
          if (!enabledBefore) {
            report.assertToBe(
              0,
              snapshotsBefore.length,
              "disabled plugin has no module snapshot"
            );
          }

          await writeCorruptPluginSource(sourceRoot, name, kind);

          let thrown: unknown;
          try {
            await harness.loader.update(name);
          } catch (error: unknown) {
            thrown = error;
          }

          report.assertToBeDefined(thrown, "corrupt placement update rejected");
          report.assertToBe(
            true,
            thrown instanceof PluginManagementError,
            "rejection is PluginManagementError"
          );
          report.assertToContain(
            String(thrown),
            "no decaf.plugin manifest",
            "error carries the placement failure"
          );
          report.assertToBeDefined(
            (thrown as PluginManagementError).originalError,
            "originalError populated"
          );

          const status = (await harness.loader.status()).find(
            (entry) => entry.name === name
          );
          report.assertToBe("1.0.0", status?.version, "status restored to v1");
          report.assertToBe(
            enabledBefore,
            status?.enabled,
            "enabled state preserved"
          );
          report.assertToBe(
            enabledBefore ? "active" : "inactive",
            status?.state,
            "runtime state preserved"
          );
          report.assertToBe(undefined, status?.error, "status error cleared");
          report.assertToBe(
            enabledBefore,
            harness.tools.has(toolV1),
            "v1 tool active only when enabled before update"
          );
          if (enabledBefore) {
            report.assertToBe(
              "tool-output-corrupt-v1",
              await runWp4Tool(harness.tools, toolV1, base),
              "v1 tool still works after placement rollback"
            );
          }

          const restoredManifest = JSON.parse(
            await readFile(join(target, "package.json"), "utf8")
          );
          report.assertToBe(
            "1.0.0",
            restoredManifest.version,
            "installed package tree restored to v1"
          );
          report.assertToEqual(
            [],
            await backupSnapshots(installRoot, name),
            "backup snapshot cleaned after rollback"
          );
          report.assertToEqual(
            [],
            await stagingDirectories(installRoot),
            "no staging directory left behind"
          );

          await submitReport(reporter, report, {
            status: 200,
            data: {
              kind,
              enabledBefore,
              failure: String(thrown),
              status,
              restoredManifest,
            },
          });
        }
      );
    }
  }
});
