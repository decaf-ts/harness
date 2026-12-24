import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdir, readFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";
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
  writeWp4ToolPlugin,
} from "./wp4-support";
import { describe, beforeEach, afterEach } from "vitest";

describe("plugin versioned module reload (WP4.1)", () => {
  const reporter = installReporter("unit-plugin-module-reload");
  let base: string;

  beforeEach(async () => {
    base = await tempDir("harness-wp4-reload-");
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
    "STEP 1 - ESM multi-file entry reloads nested imported value across update and unregisters the old tool",
    async () => {
      const report = newReport();
      const { harness, installRoot, sourceRoot } = await setupHarness();
      const name = "wp4-esm-reload-plugin";
      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "1.0.0",
        format: "esm",
        nestedValue: "esm-v1",
        toolName: "wp4_esm_tool_v1",
      });

      const installed = await harness.loader.install(join(sourceRoot, name));
      report.assertToBe(false, installed.enabled, "installed disabled");
      const enabled = await harness.loader.enable(name);
      report.assertToBe(true, enabled.enabled, "v1 enabled");
      report.assertToBe("1.0.0", enabled.version, "v1 version");
      report.assertToBe(
        true,
        harness.tools.has("wp4_esm_tool_v1"),
        "v1 tool registered"
      );
      report.assertToBe(
        "tool-output-esm-v1",
        await runWp4Tool(harness.tools, "wp4_esm_tool_v1", base),
        "v1 tool reads nested ESM value"
      );

      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "2.0.0",
        format: "esm",
        nestedValue: "esm-v2",
        toolName: "wp4_esm_tool_v2",
      });

      const updated = await harness.loader.update(name);
      report.assertToBe("2.0.0", updated.version, "v2 version reported");
      report.assertToBe(true, updated.enabled, "v2 stays enabled");
      report.assertToBe("active", updated.state, "v2 active");
      report.assertToBe(
        false,
        harness.tools.has("wp4_esm_tool_v1"),
        "old v1 tool unregistered"
      );
      report.assertToBe(
        true,
        harness.tools.has("wp4_esm_tool_v2"),
        "new v2 tool registered"
      );
      report.assertToBe(
        "tool-output-esm-v2",
        await runWp4Tool(harness.tools, "wp4_esm_tool_v2", base),
        "v2 tool reads updated nested ESM value"
      );
      report.assertToEqual(
        [],
        await backupSnapshots(installRoot, name),
        "backup snapshot discarded after commit"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { version: updated.version, snapshots: await snapshotDigests(installRoot, name) },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - CJS multi-file entry reloads required nested value across update from a fresh snapshot",
    async () => {
      const report = newReport();
      const { harness, installRoot, sourceRoot } = await setupHarness();
      const name = "wp4-cjs-reload-plugin";
      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "1.0.0",
        format: "cjs",
        nestedValue: "cjs-v1",
        toolName: "wp4_cjs_tool_v1",
      });

      const installed = await harness.loader.install(join(sourceRoot, name));
      report.assertToBe(false, installed.enabled, "installed disabled");
      const enabled = await harness.loader.enable(name);
      report.assertToBe(true, enabled.enabled, "v1 enabled");
      report.assertToBe(
        true,
        harness.tools.has("wp4_cjs_tool_v1"),
        "v1 tool registered"
      );
      report.assertToBe(
        "tool-output-cjs-v1",
        await runWp4Tool(harness.tools, "wp4_cjs_tool_v1", base),
        "v1 tool reads nested CJS value"
      );
      const firstSnapshot = (
        harness.loader as unknown as {
          moduleSnapshots: Map<string, { root: string }>;
        }
      ).moduleSnapshots.get(name)?.root;
      report.assertToBeDefined(firstSnapshot, "v1 snapshot recorded");

      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "2.0.0",
        format: "cjs",
        nestedValue: "cjs-v2",
        toolName: "wp4_cjs_tool_v2",
      });

      const updated = await harness.loader.update(name);
      report.assertToBe("2.0.0", updated.version, "v2 version reported");
      report.assertToBe(true, updated.enabled, "v2 stays enabled");
      report.assertToBe(
        false,
        harness.tools.has("wp4_cjs_tool_v1"),
        "old v1 tool unregistered"
      );
      report.assertToBe(
        true,
        harness.tools.has("wp4_cjs_tool_v2"),
        "new v2 tool registered"
      );
      report.assertToBe(
        "tool-output-cjs-v2",
        await runWp4Tool(harness.tools, "wp4_cjs_tool_v2", base),
        "v2 tool reads updated nested CJS value"
      );
      const secondSnapshot = (
        harness.loader as unknown as {
          moduleSnapshots: Map<string, { root: string }>;
        }
      ).moduleSnapshots.get(name)?.root;
      report.assertToBeDefined(secondSnapshot, "v2 snapshot recorded");
      report.assertToBe(
        false,
        firstSnapshot === secondSnapshot,
        "v2 loads from a distinct module snapshot directory"
      );
      report.assertToEqual(
        [],
        await backupSnapshots(installRoot, name),
        "backup snapshot discarded after commit"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          version: updated.version,
          firstSnapshot,
          snapshots: await snapshotDigests(installRoot, name),
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - unchanged content reuses the same snapshot directory, then active plus previous snapshots are retained and older ones pruned",
    async () => {
      const report = newReport();
      const { harness, installRoot, sourceRoot } = await setupHarness();
      const name = "wp4-snapshot-plugin";
      const source = join(sourceRoot, name);
      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "1.0.0",
        format: "esm",
        nestedValue: "snap-v1",
        toolName: "wp4_snap_tool_v1",
      });

      await harness.loader.install(source);
      await harness.loader.enable(name);
      const initialDigests = await snapshotDigests(installRoot, name);
      report.assertToBe(1, initialDigests.length, "one initial snapshot");
      const digestV1 = initialDigests[0];
      const readyFile = join(
        installRoot,
        "module-cache",
        name,
        digestV1,
        ".ready"
      );
      const readyBefore = await stat(readyFile);
      report.assertToBe(
        digestV1,
        (await readFile(readyFile, "utf8")).trim(),
        "ready marker carries digest"
      );

      const sameContentUpdate = await harness.loader.update(name);
      report.assertToBe(
        "1.0.0",
        sameContentUpdate.version,
        "same-content update keeps version"
      );
      report.assertToBe(true, sameContentUpdate.enabled, "plugin active");
      const afterSameUpdate = await snapshotDigests(installRoot, name);
      const readyAfter = await stat(readyFile);
      report.assertToEqual(
        [digestV1],
        afterSameUpdate,
        "unchanged digest reused the same snapshot directory"
      );
      report.assertToBe(
        readyBefore.ino,
        readyAfter.ino,
        "reused snapshot ready marker was not recreated"
      );

      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "2.0.0",
        format: "esm",
        nestedValue: "snap-v2",
        toolName: "wp4_snap_tool_v2",
      });
      await harness.loader.update(name);
      const digestV2 = basename(
        (
          harness.loader as unknown as {
            moduleSnapshots: Map<string, { root: string }>;
          }
        ).moduleSnapshots.get(name)!.root
      );
      const afterV2 = await snapshotDigests(installRoot, name);
      report.assertToBe(2, afterV2.length, "v2 retains active and previous");
      report.assertToContain(afterV2, digestV1, "previous snapshot retained");
      report.assertToContain(afterV2, digestV2, "v2 snapshot active");
      report.assertToBe(
        false,
        afterV2.includes(digestV2) && digestV2 === digestV1,
        "v2 digest differs from v1"
      );

      await writeWp4ToolPlugin(sourceRoot, name, {
        version: "3.0.0",
        format: "esm",
        nestedValue: "snap-v3",
        toolName: "wp4_snap_tool_v3",
      });
      const updated = await harness.loader.update(name);
      const digestV3 = basename(
        (
          harness.loader as unknown as {
            moduleSnapshots: Map<string, { root: string }>;
          }
        ).moduleSnapshots.get(name)!.root
      );
      const afterV3 = await snapshotDigests(installRoot, name);
      report.assertToBe("3.0.0", updated.version, "v3 version reported");
      report.assertToBe(2, afterV3.length, "v3 keeps only active and previous");
      report.assertToContain(afterV3, digestV2, "v2 retained as previous");
      report.assertToContain(afterV3, digestV3, "v3 snapshot active");
      report.assertToBe(
        false,
        afterV3.includes(digestV1),
        "oldest v1 snapshot pruned after later commit"
      );
      report.assertToBe(
        "tool-output-snap-v3",
        await runWp4Tool(harness.tools, "wp4_snap_tool_v3", base),
        "v3 tool reloads nested value"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { digestV1, digestV2, digestV3, afterV2, afterV3 },
      });
    }
  );
});
