import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { HarnessRegistry } from "../../../src/backend/core/registry/HarnessRegistry";
import { SkillRegistryService } from "../../../src/backend/core/skills/SkillRegistryService";
import {
  PluginLoaderService,
  isIgnoredPluginWatchPath,
} from "../../../src/backend/plugins/PluginLoaderService";
import { PluginWatcherService } from "../../../src/backend/plugins/PluginWatcherService";
import type {
  BundleContext,
  InstalledPlugin,
} from "../../../src/backend/plugins/types";
import { HarnessInspectTool } from "../../../src/backend/plugins/tools/harness-inspect.tool";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  tempDir,
  waitFor,
  waitForFsWatch,
  waitForWatchedChange,
} from "../core/tools/support";
import {
  createWp43Harness,
  moduleSnapshotRoot,
  runWp43Tool,
  writeFailingEntry,
  writeGoodEntry,
  writeGoodNested,
  writeSyntaxBrokenNested,
  writeWp43Plugin,
  type Wp43Harness,
} from "./wp43-support";
import { describe, beforeEach, afterEach } from "vitest";

async function pluginStatus(harness: Wp43Harness, name: string) {
  return (await harness.loader.status()).find((entry) => entry.name === name);
}

function loaderReloadDigests(
  loader: PluginLoaderService
): Map<string, string> {
  return (loader as unknown as { reloadDigests: Map<string, string> })
    .reloadDigests;
}

async function packageSourceDigest(
  loader: PluginLoaderService,
  directory: string
): Promise<string> {
  return (
    loader as unknown as {
      digestPackageTree(sourceRoot: string): Promise<string>;
    }
  ).digestPackageTree(directory);
}

async function writeTransientFailingEntry(
  directory: string,
  name: string,
  toolName: string,
  gatePath: string,
  failureMessage: string
): Promise<void> {
  const source = `import { existsSync } from "node:fs";
import { value } from "./nested.mjs";
const parameters = { type: "object", properties: {}, additionalProperties: false };
const description = "WP4.3 transient hot reload fixture tool";
export const bundles = [{
  name: ${JSON.stringify(`${name}-bundle`)},
  register(ctx) {
    void value;
    if (existsSync(${JSON.stringify(gatePath)})) {
      throw new Error(${JSON.stringify(failureMessage)});
    }
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(toolName)},
      description,
      parameters,
      definition() {
        return {
          name: ${JSON.stringify(toolName)},
          description,
          parameters,
          requiresApproval: false,
        };
      },
      async execute() { return "tool-output-" + value; },
    }));
  },
}];
`;
  await writeFile(join(directory, "entry.mjs"), source, "utf8");
}

describe("plugin watcher hot reload (WP4.3)", () => {
  const reporter = installReporter("unit-plugin-watcher-hot-reload");
  let base: string;
  let harness: Wp43Harness;
  let stopWatcher: (() => void) | undefined;

  beforeEach(async () => {
    base = await tempDir("harness-wp43-unit-");
    harness = await createWp43Harness(base);
    stopWatcher = undefined;
  });

  afterEach(async () => {
    stopWatcher?.();
    stopWatcher = undefined;
    await harness.watcher.whenIdle().catch(() => undefined);
    try {
      const statuses = await harness.loader.status();
      for (const status of statuses) {
        if (status.enabled) {
          await harness.loader.disable(status.name).catch(() => undefined);
        }
      }
    } catch {
      // best effort cleanup
    }
    await removeDir(base);
  });

  async function startWatcher(debounceMs = 40): Promise<() => void> {
    const roots = harness.loader.watchRoots();
    await waitForFsWatch(roots);
    return harness.watcher.start({
      roots,
      loader: harness.loader,
      debounceMs,
    });
  }

  void itReportsOnFailure(
    "STEP 1 - enabled source plugin hot reloads a nested module through the watcher without a restart",
    async () => {
      const report = newReport();
      const name = "wp43-hot-enabled";
      const toolName = "wp43_hot_tool";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      const enabled = await harness.loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin enabled at v1");
      report.assertToBe("active", enabled.state, "plugin active at v1");
      report.assertToBe(
        "tool-output-v1",
        await runWp43Tool(harness.tools, toolName, base),
        "initial tool output reads v1 nested module"
      );

      stopWatcher = await startWatcher();
      report.assertToBe(true, harness.watcher.status().active, "watcher active");

      await writeGoodNested(directory, "v2");
      const observed = await waitForWatchedChange(
        async () => ({
          output: await runWp43Tool(harness.tools, toolName, base),
          status: await pluginStatus(harness, name),
          watcher: harness.watcher.status(),
        }),
        (value) =>
          value.output === "tool-output-v2" &&
          value.status?.enabled === true &&
          value.status?.requiresRestart !== true,
        () => writeGoodNested(directory, "v2"),
        12000,
        25,
        150
      );
      const watcher = await waitFor(
        async () => harness.watcher.status(),
        (status) => status.reloads >= 1 && status.lastReload?.ok === true,
        3000
      );

      report.assertToBe(
        "tool-output-v2",
        observed.output,
        "nested module edit changed tool output through the watcher"
      );
      report.assertToBe(true, observed.status?.enabled, "plugin stays enabled");
      report.assertToBe("active", observed.status?.state, "plugin stays active");
      report.assertToBe(
        "1.0.0",
        observed.status?.version,
        "version unchanged without an update or restart"
      );
      report.assertToBe(undefined, observed.status?.error, "no reload error");
      report.assertToBe(
        undefined,
        observed.status?.requiresRestart,
        "no restart required"
      );
      report.assertToBe(true, watcher.active, "watcher still active");
      report.assertToBe(
        true,
        watcher.reloads >= 1,
        "watcher recorded a reload"
      );
      report.assertToBe(
        true,
        watcher.lastReload?.ok === true,
        "watcher last reload succeeded"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          output: observed.output,
          status: observed.status,
          watcher,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - rapid edits within the debounce window coalesce into one reload",
    async () => {
      const report = newReport();
      const name = "wp43-hot-debounce";
      const toolName = "wp43_debounce_tool";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      await harness.loader.enable(name);
      stopWatcher = await startWatcher(150);

      await writeGoodNested(directory, "prime");
      await waitForWatchedChange(
        () => runWp43Tool(harness.tools, toolName, base),
        (output) => output === "tool-output-prime",
        () => writeGoodNested(directory, "prime"),
        12000,
        25,
        150
      );
      await waitFor(
        async () => harness.watcher.status().pending,
        (pending) => pending.length === 0,
        3000
      );
      await harness.watcher.whenIdle();

      let reloadCalls = 0;
      const originalReload = harness.loader.reload.bind(harness.loader);
      (
        harness.loader as unknown as {
          reload: typeof harness.loader.reload;
        }
      ).reload = async (plugin, ...args) => {
        reloadCalls += 1;
        return originalReload(plugin, ...args);
      };

      for (const value of [
        "v-burst-a",
        "v-burst-b",
        "v-burst-c",
        "v-burst-d",
        "v-burst-final",
      ]) {
        await writeGoodNested(directory, value);
      }

      const output = await waitFor(
        () => runWp43Tool(harness.tools, toolName, base),
        (value) => value === "tool-output-v-burst-final",
        12000
      );
      await waitFor(
        async () => harness.watcher.status().pending,
        (pending) => pending.length === 0,
        3000
      );
      await harness.watcher.whenIdle();
      await sleep(350);

      report.assertToBe(
        "tool-output-v-burst-final",
        output,
        "final burst value loaded"
      );
      report.assertToBe(
        1,
        reloadCalls,
        "five rapid writes coalesced into one loader reload"
      );
      report.assertToBe(
        true,
        harness.watcher.status().reloads >= 2,
        "watcher counted prime plus coalesced reload"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          output,
          reloadCalls,
          watcher: harness.watcher.status(),
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - syntax import failure keeps the previous runtime and reports error with recovery on a later good edit",
    async () => {
      const report = newReport();
      const name = "wp43-hot-syntax";
      const toolName = "wp43_syntax_tool";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      await harness.loader.enable(name);
      stopWatcher = await startWatcher();

      await writeSyntaxBrokenNested(directory);
      const failed = await waitForWatchedChange(
        async () => ({
          status: await pluginStatus(harness, name),
          watcher: harness.watcher.status(),
        }),
        (value) =>
          value.status?.requiresRestart === true &&
          typeof value.status.error === "string" &&
          value.watcher.lastReload?.ok === false,
        () => writeSyntaxBrokenNested(directory),
        12000,
        25,
        150
      );

      report.assertToBe(true, failed.status?.enabled, "plugin stays enabled");
      report.assertToBe("active", failed.status?.state, "plugin stays active");
      report.assertToBeDefined(failed.status?.error, "status error reported");
      report.assertToContain(
        String(failed.status?.error ?? ""),
        "Failed to reload plugin",
        "status error names reload failure"
      );
      report.assertToBe(
        true,
        failed.status?.requiresRestart,
        "status requiresRestart flagged"
      );
      report.assertToContain(
        String(failed.status?.restartReason ?? ""),
        "Failed to reload plugin",
        "status restartReason recorded"
      );
      report.assertToBe(
        "tool-output-v1",
        await runWp43Tool(harness.tools, toolName, base),
        "old tool runtime keeps working after syntax failure"
      );
      report.assertToBe(
        true,
        failed.watcher.errors.some(
          (entry) =>
            entry.plugin === name &&
            entry.message.includes("Failed to reload plugin")
        ),
        "watcher error list records the failed reload"
      );
      report.assertToBe(
        false,
        failed.watcher.lastReload?.ok,
        "watcher lastReload marks failure"
      );

      await writeGoodNested(directory, "v2");
      const recovered = await waitForWatchedChange(
        async () => ({
          output: await runWp43Tool(harness.tools, toolName, base),
          status: await pluginStatus(harness, name),
          watcher: harness.watcher.status(),
        }),
        (value) =>
          value.output === "tool-output-v2" &&
          value.status?.error === undefined &&
          value.status?.requiresRestart === undefined &&
          value.watcher.lastReload?.ok === true,
        () => writeGoodNested(directory, "v2"),
        12000,
        25,
        150
      );

      report.assertToBe(
        "tool-output-v2",
        recovered.output,
        "later good edit reloads the new tool output"
      );
      report.assertToBe(undefined, recovered.status?.error, "status error cleared");
      report.assertToBe(
        undefined,
        recovered.status?.requiresRestart,
        "requiresRestart cleared"
      );
      report.assertToBe(
        undefined,
        recovered.status?.restartReason,
        "restartReason cleared"
      );
      report.assertToBe(
        true,
        recovered.watcher.lastReload?.ok === true,
        "watcher records successful recovery reload"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          failed: failed.status,
          recovered: recovered.status,
          output: recovered.output,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - register failure keeps the previous runtime and recovers on a later good edit",
    async () => {
      const report = newReport();
      const name = "wp43-hot-register";
      const toolName = "wp43_register_tool";
      const failureMessage = "wp43-register-boom";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      await harness.loader.enable(name);
      stopWatcher = await startWatcher();

      await writeFailingEntry(directory, name, failureMessage);
      const failed = await waitForWatchedChange(
        async () => ({
          status: await pluginStatus(harness, name),
          watcher: harness.watcher.status(),
        }),
        (value) =>
          value.status?.requiresRestart === true &&
          String(value.status.error ?? "").includes(failureMessage) &&
          value.watcher.lastReload?.ok === false,
        () => writeFailingEntry(directory, name, failureMessage),
        12000,
        25,
        150
      );

      report.assertToBe(true, failed.status?.enabled, "plugin stays enabled");
      report.assertToBe("active", failed.status?.state, "plugin stays active");
      report.assertToContain(
        String(failed.status?.error ?? ""),
        failureMessage,
        "status error carries register failure"
      );
      report.assertToBe(
        true,
        failed.status?.requiresRestart,
        "status requiresRestart flagged"
      );
      report.assertToContain(
        String(failed.status?.restartReason ?? ""),
        failureMessage,
        "status restartReason carries register failure"
      );
      report.assertToBe(
        "tool-output-v1",
        await runWp43Tool(harness.tools, toolName, base),
        "old tool runtime keeps working after register failure"
      );
      report.assertToBe(
        true,
        failed.watcher.errors.some(
          (entry) =>
            entry.plugin === name &&
            entry.message.includes(failureMessage)
        ),
        "watcher error list records register failure"
      );

      await writeGoodNested(directory, "v3");
      await writeGoodEntry(directory, name, toolName);
      const recovered = await waitForWatchedChange(
        async () => ({
          output: await runWp43Tool(harness.tools, toolName, base),
          status: await pluginStatus(harness, name),
          watcher: harness.watcher.status(),
        }),
        (value) =>
          value.output === "tool-output-v3" &&
          value.status?.error === undefined &&
          value.status?.requiresRestart === undefined &&
          value.watcher.lastReload?.ok === true,
        async () => {
          await writeGoodNested(directory, "v3");
          await writeGoodEntry(directory, name, toolName);
        },
        12000,
        25,
        150
      );

      report.assertToBe(
        "tool-output-v3",
        recovered.output,
        "later good edit reloads the new tool output"
      );
      report.assertToBe(undefined, recovered.status?.error, "status error cleared");
      report.assertToBe(
        undefined,
        recovered.status?.requiresRestart,
        "requiresRestart cleared"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          failed: failed.status,
          recovered: recovered.status,
          output: recovered.output,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - editing a disabled plugin refreshes metadata without activating and the next enable loads the new output",
    async () => {
      const report = newReport();
      const name = "wp43-hot-disabled";
      const toolName = "wp43_disabled_tool";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      const initial = await pluginStatus(harness, name);
      report.assertToBe(false, initial?.enabled, "plugin starts disabled");
      report.assertToBe("inactive", initial?.state, "plugin starts inactive");

      stopWatcher = await startWatcher();
      await writeGoodNested(directory, "v2");
      const observed = await waitForWatchedChange(
        async () => ({
          status: await pluginStatus(harness, name),
          watcher: harness.watcher.status(),
        }),
        (value) =>
          value.watcher.reloads >= 1 &&
          value.watcher.lastReload?.ok === true &&
          value.status?.enabled === false,
        () => writeGoodNested(directory, "v2"),
        12000,
        25,
        150
      );

      report.assertToBe(false, observed.status?.enabled, "disabled plugin stays disabled");
      report.assertToBe(
        undefined,
        harness.tools.get(toolName),
        "disabled plugin tool is not registered"
      );
      report.assertToBe(
        undefined,
        await runWp43Tool(harness.tools, toolName, base),
        "no tool output while disabled"
      );
      report.assertToBe(
        true,
        observed.watcher.lastReload?.ok === true,
        "disabled reload metadata refresh reported ok"
      );

      const enabled = await harness.loader.enable(name);
      report.assertToBe(true, enabled.enabled, "explicit enable activates plugin");
      report.assertToBe("active", enabled.state, "enabled plugin is active");
      report.assertToBe(
        "tool-output-v2",
        await runWp43Tool(harness.tools, toolName, base),
        "next enable loads the new nested output"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          observed: observed.status,
          enabled,
          output: await runWp43Tool(harness.tools, toolName, base),
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - loader.reload on a disabled plugin invalidates cached modules so the next enable resolves a fresh snapshot",
    async () => {
      const report = newReport();
      const name = "wp43-reload-disabled-cache";
      const toolName = "wp43_reload_cache_tool";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      await harness.loader.enable(name);
      const snapshotV1 = moduleSnapshotRoot(harness.loader, name);
      report.assertToBeDefined(snapshotV1, "v1 module snapshot recorded");
      report.assertToBe(
        "tool-output-v1",
        await runWp43Tool(harness.tools, toolName, base),
        "v1 tool output"
      );

      const disabled = await harness.loader.disable(name);
      report.assertToBe(false, disabled.enabled, "plugin disabled");
      report.assertToBe(
        undefined,
        harness.tools.get(toolName),
        "disabled tool unregistered from previous runtime"
      );

      await writeGoodNested(directory, "v2");
      const reloaded = await harness.loader.reload(name);
      report.assertToBe(false, reloaded.enabled, "reload keeps plugin disabled");
      report.assertToBe("inactive", reloaded.state, "reload keeps plugin inactive");
      report.assertToBe(undefined, reloaded.error, "reload reports no error");
      report.assertToBe(
        undefined,
        reloaded.requiresRestart,
        "reload does not require restart"
      );
      report.assertToBe(
        undefined,
        harness.tools.get(toolName),
        "reload does not activate a disabled plugin"
      );
      report.assertToBe(
        undefined,
        await runWp43Tool(harness.tools, toolName, base),
        "disabled plugin has no tool output after reload"
      );

      const enabledAgain = await harness.loader.enable(name);
      report.assertToBe(true, enabledAgain.enabled, "plugin enabled again");
      report.assertToBe(
        "tool-output-v2",
        await runWp43Tool(harness.tools, toolName, base),
        "next enable loads the fresh v2 output"
      );
      const snapshotV2 = moduleSnapshotRoot(harness.loader, name);
      report.assertToBeDefined(snapshotV2, "v2 module snapshot recorded");
      report.assertToBe(
        false,
        snapshotV1 === snapshotV2,
        "fresh content-digest snapshot used after cache invalidation"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          reloaded,
          snapshotV1,
          snapshotV2,
          output: await runWp43Tool(harness.tools, toolName, base),
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - watcher is inactive until start and boot configuration defaults plugins.watch to false",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );
      const keys = ["HARNESS__PLUGINS__WATCH", "PLUGINS__WATCH"];
      const previous = new Map(keys.map((key) => [key, process.env[key]]));
      try {
        for (const key of keys) delete process.env[key];

        const fresh = new PluginWatcherService();
        const status = fresh.status();
        report.assertToBe(false, status.enabled, "fresh watcher enabled false");
        report.assertToBe(false, status.active, "fresh watcher active false");
        report.assertToEqual([], status.roots, "fresh watcher has no roots");
        report.assertToBe(150, status.debounceMs, "default debounce 150");
        report.assertToEqual([], status.pending, "fresh watcher has no pending");
        report.assertToBe(0, status.reloads, "fresh watcher reload count 0");
        report.assertToEqual([], status.errors, "fresh watcher has no errors");
        await fresh.whenIdle();
        report.assertToBe(false, fresh.status().active, "watcher stays inactive");

        const defaults = resolveHarnessBootConfig({});
        report.assertToBe(
          false,
          defaults.plugins.watch,
          "boot config plugins.watch defaults false"
        );
        report.assertToBe(
          150,
          defaults.plugins.debounceMs,
          "boot config debounce defaults 150"
        );

        process.env.HARNESS__PLUGINS__WATCH = "true";
        const fromHarnessEnv = resolveHarnessBootConfig({});
        report.assertToBe(
          true,
          fromHarnessEnv.plugins.watch,
          "HARNESS__PLUGINS__WATCH=true enables plugin watch"
        );

        const explicitOff = resolveHarnessBootConfig({
          plugins: { watch: false, debounceMs: 25 },
        });
        report.assertToBe(
          false,
          explicitOff.plugins.watch,
          "explicit options override env watch=true"
        );
        report.assertToBe(25, explicitOff.plugins.debounceMs, "explicit debounce");

        const explicitOn = resolveHarnessBootConfig({
          plugins: { watch: true, debounceMs: 30 },
        });
        report.assertToBe(true, explicitOn.plugins.watch, "explicit watch=true");
        report.assertToBe(30, explicitOn.plugins.debounceMs, "explicit debounce 30");

        delete process.env.HARNESS__PLUGINS__WATCH;
        process.env.PLUGINS__WATCH = "true";
        const fromPluginsEnv = resolveHarnessBootConfig({});
        report.assertToBe(
          true,
          fromPluginsEnv.plugins.watch,
          "PLUGINS__WATCH=true enables plugin watch"
        );

        await submitReport(reporter, report, {
          status: 200,
          data: {
            status,
            defaults: defaults.plugins,
            fromHarnessEnv: fromHarnessEnv.plugins,
            explicitOff: explicitOff.plugins,
            explicitOn: explicitOn.plugins,
            fromPluginsEnv: fromPluginsEnv.plugins,
          },
        });
      } finally {
        for (const key of keys) {
          const value = previous.get(key);
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    }
  );

  void itReportsOnFailure(
    "STEP 8 - ignored dependency, cache, backup, staging, and upstream paths do not trigger reloads",
    async () => {
      const report = newReport();
      const name = "wp43-ignored-paths";
      const toolName = "wp43_ignored_tool";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      await harness.loader.enable(name);
      stopWatcher = await startWatcher(40);

      const ignoredPaths = [
        join(directory, "node_modules", "dep", "nested.mjs"),
        join(directory, "upstream", "nested.mjs"),
        join(directory, "module-cache", "cache", "nested.mjs"),
        join(directory, ".backups", "backup", "nested.mjs"),
        join(directory, ".staging-temp", "nested.mjs"),
        join(directory, ".bak-old", "nested.mjs"),
        join(directory, ".git", "index"),
      ];
      for (const path of ignoredPaths) {
        report.assertToBe(
          true,
          isIgnoredPluginWatchPath(path),
          `ignored path predicate: ${path}`
        );
      }
      report.assertToBe(
        false,
        isIgnoredPluginWatchPath(join(directory, "nested.mjs")),
        "regular plugin source path is not ignored"
      );

      for (const path of ignoredPaths) {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, "export const ignored = true;\n", "utf8");
      }
      await sleep(400);

      report.assertToBe(
        0,
        harness.watcher.status().reloads,
        "ignored writes triggered no reload"
      );
      report.assertToBe(
        "tool-output-v1",
        await runWp43Tool(harness.tools, toolName, base),
        "tool output unchanged after ignored writes"
      );

      await writeGoodNested(directory, "v2");
      const output = await waitForWatchedChange(
        () => runWp43Tool(harness.tools, toolName, base),
        (value) => value === "tool-output-v2",
        () => writeGoodNested(directory, "v2"),
        12000,
        25,
        150
      );
      const watcher = await waitFor(
        async () => harness.watcher.status(),
        (status) => status.reloads >= 1,
        3000
      );
      report.assertToBe(
        "tool-output-v2",
        output,
        "real source edit still triggers reload"
      );
      report.assertToBe(
        true,
        watcher.reloads >= 1,
        "watcher reload count incremented for real source edit"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          output,
          watcher,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 9 - harness_inspect surfaces pluginWatcher status/errors and plugin requiresRestart with inactive defaults",
    async () => {
      const report = newReport();
      const name = "wp43-inspect-plugin";
      const toolName = "wp43_inspect_tool";
      const failureMessage = "wp43-inspect-boom";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      await harness.loader.enable(name);
      stopWatcher = await startWatcher();

      await writeFailingEntry(directory, name, failureMessage);
      await waitForWatchedChange(
        async () => ({
          status: await pluginStatus(harness, name),
          watcher: harness.watcher.status(),
        }),
        (value) =>
          value.status?.requiresRestart === true &&
          String(value.status.error ?? "").includes(failureMessage) &&
          value.watcher.lastReload?.ok === false,
        () => writeFailingEntry(directory, name, failureMessage),
        12000,
        25,
        150
      );

      const bus = new EventBus();
      bus.clear();
      const registry = new HarnessRegistry();
      const skills = new SkillRegistryService();
      const inspect = new HarnessInspectTool({
        registry,
        bus,
        tools: harness.tools,
        skills,
        prompts: harness.prompts,
        plugins: harness.loader,
        pluginWatcher: harness.watcher,
      });
      const output = await inspect.execute(
        {},
        {
          sessionId: "wp43-inspect-session",
          workspaceRoot: base,
          workingDirectory: base,
        }
      );
      const snapshot = output.meta as Record<string, any>;
      const watcherStatus = snapshot.pluginWatcher;

      report.assertToBe(true, watcherStatus?.enabled, "inspect watcher enabled");
      report.assertToBe(true, watcherStatus?.active, "inspect watcher active");
      report.assertToContain(
        watcherStatus?.roots ?? [],
        harness.sourceRoot,
        "inspect watcher roots include source root"
      );
      report.assertToBe(40, watcherStatus?.debounceMs, "inspect watcher debounce");
      report.assertToBe(
        true,
        (watcherStatus?.reloads ?? 0) >= 1,
        "inspect watcher reload count"
      );
      report.assertToBe(
        true,
        (watcherStatus?.errors ?? []).some(
          (entry: Record<string, any>) =>
            entry.plugin === name &&
            String(entry.message ?? "").includes(failureMessage)
        ),
        "inspect watcher errors surface failed reload"
      );
      report.assertToBe(
        false,
        watcherStatus?.lastReload?.ok,
        "inspect watcher lastReload ok false"
      );
      const inspectedPlugin = (snapshot.plugins ?? []).find(
        (entry: Record<string, any>) => entry.name === name
      );
      report.assertToBe(
        true,
        inspectedPlugin?.requiresRestart,
        "inspect plugin requiresRestart true"
      );
      report.assertToContain(
        String(inspectedPlugin?.restartReason ?? ""),
        failureMessage,
        "inspect plugin restartReason carries failure"
      );
      report.assertToContain(
        String(inspectedPlugin?.error ?? ""),
        failureMessage,
        "inspect plugin error carries failure"
      );

      const inactiveInspect = new HarnessInspectTool({
        registry,
        bus,
        tools: harness.tools,
        skills,
        prompts: harness.prompts,
        plugins: harness.loader,
      });
      const inactiveOutput = await inactiveInspect.execute(
        {},
        {
          sessionId: "wp43-inspect-inactive",
          workspaceRoot: base,
          workingDirectory: base,
        }
      );
      const inactiveSnapshot = inactiveOutput.meta as Record<string, any>;
      const inactiveWatcher = inactiveSnapshot.pluginWatcher;
      report.assertToBe(false, inactiveWatcher?.enabled, "inactive enabled false");
      report.assertToBe(false, inactiveWatcher?.active, "inactive active false");
      report.assertToEqual([], inactiveWatcher?.roots, "inactive roots empty");
      report.assertToBe(150, inactiveWatcher?.debounceMs, "inactive debounce 150");
      report.assertToEqual([], inactiveWatcher?.pending, "inactive pending empty");
      report.assertToBe(0, inactiveWatcher?.reloads, "inactive reloads 0");
      report.assertToEqual([], inactiveWatcher?.errors, "inactive errors empty");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          watcherStatus,
          inspectedPlugin,
          inactiveWatcher,
        },
      });
    }
  );
  void itReportsOnFailure(
    "STEP 10 - failed reload retry against unchanged source re-attempts and succeeds after a transient failure clears",
    async () => {
      const report = newReport();
      const name = "wp43-hot-failed-retry";
      const toolName = "wp43_retry_tool";
      const failureMessage = "wp43-transient-boom";
      const gatePath = join(base, "transient-reload-gate");
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      const enabled = await harness.loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin enabled at v1");
      report.assertToBe(
        "tool-output-v1",
        await runWp43Tool(harness.tools, toolName, base),
        "initial tool output reads v1 nested module"
      );
      const snapshotV1 = moduleSnapshotRoot(harness.loader, name);
      report.assertToBeDefined(snapshotV1, "v1 module snapshot recorded");
      const digestV1 = await packageSourceDigest(harness.loader, directory);
      report.assertToBe(
        digestV1,
        loaderReloadDigests(harness.loader).get(name),
        "initial activation seeds reloadDigests with v1 digest"
      );

      await writeFile(gatePath, "blocked\n", "utf8");
      await writeGoodNested(directory, "v2");
      await writeTransientFailingEntry(
        directory,
        name,
        toolName,
        gatePath,
        failureMessage
      );
      const digestV2 = await packageSourceDigest(harness.loader, directory);
      report.assertToBe(
        false,
        digestV1 === digestV2,
        "source tree digest changed from v1 to v2"
      );

      const failed = await harness.loader.reload(name);
      report.assertToBe(true, failed.enabled, "plugin stays enabled after failure");
      report.assertToBe("active", failed.state, "previous runtime restored active");
      report.assertToContain(
        String(failed.error ?? ""),
        failureMessage,
        "failed reload records transient error"
      );
      report.assertToBe(
        true,
        failed.requiresRestart,
        "failed reload sets requiresRestart"
      );
      report.assertToContain(
        String(failed.restartReason ?? ""),
        failureMessage,
        "failed reload records restartReason"
      );
      report.assertToBe(
        "tool-output-v1",
        await runWp43Tool(harness.tools, toolName, base),
        "previous v1 runtime keeps serving after failed reload"
      );
      report.assertToBe(
        snapshotV1,
        moduleSnapshotRoot(harness.loader, name),
        "failed reload restores the previous v1 snapshot"
      );
      report.assertToBe(
        digestV1,
        loaderReloadDigests(harness.loader).get(name),
        "failed reload restores the previous v1 reload digest"
      );

      await rm(gatePath, { force: true });
      const digestAfterGateClear = await packageSourceDigest(
        harness.loader,
        directory
      );
      report.assertToBe(
        digestV2,
        digestAfterGateClear,
        "clearing the external transient gate leaves the source digest unchanged"
      );

      const retried = await harness.loader.reload(name);
      report.assertToBe(true, retried.enabled, "plugin enabled after retry");
      report.assertToBe("active", retried.state, "plugin active after retry");
      report.assertToBe(undefined, retried.error, "retry clears status error");
      report.assertToBe(
        undefined,
        retried.requiresRestart,
        "retry clears requiresRestart"
      );
      report.assertToBe(
        undefined,
        retried.restartReason,
        "retry clears restartReason"
      );
      report.assertToBe(
        "tool-output-v2",
        await runWp43Tool(harness.tools, toolName, base),
        "retry against unchanged source loads the new v2 runtime output"
      );
      report.assertToBe(
        digestV2,
        loaderReloadDigests(harness.loader).get(name),
        "successful retry records the v2 reload digest"
      );
      const stored = await pluginStatus(harness, name);
      report.assertToBe(undefined, stored?.error, "stored status error cleared");
      report.assertToBe(
        undefined,
        stored?.requiresRestart,
        "stored status requiresRestart cleared"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          failed,
          retried,
          stored,
          output: await runWp43Tool(harness.tools, toolName, base),
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 11 - changed-source reload loads the new runtime output and keeps status clean",
    async () => {
      const report = newReport();
      const name = "wp43-reload-changed-source";
      const toolName = "wp43_changed_source_tool";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      await harness.loader.enable(name);
      const snapshotV1 = moduleSnapshotRoot(harness.loader, name);
      report.assertToBeDefined(snapshotV1, "v1 module snapshot recorded");
      report.assertToBe(
        "tool-output-v1",
        await runWp43Tool(harness.tools, toolName, base),
        "initial output v1"
      );

      await writeGoodNested(directory, "v2");
      const reloaded = await harness.loader.reload(name);
      report.assertToBe(true, reloaded.enabled, "changed-source reload keeps enabled");
      report.assertToBe("active", reloaded.state, "changed-source reload active");
      report.assertToBe("1.0.0", reloaded.version, "version unchanged");
      report.assertToBe(undefined, reloaded.error, "changed-source reload no error");
      report.assertToBe(
        undefined,
        reloaded.requiresRestart,
        "changed-source reload no requiresRestart"
      );
      report.assertToBe(
        "tool-output-v2",
        await runWp43Tool(harness.tools, toolName, base),
        "changed-source reload loads v2 runtime output"
      );
      const snapshotV2 = moduleSnapshotRoot(harness.loader, name);
      report.assertToBeDefined(snapshotV2, "v2 module snapshot recorded");
      report.assertToBe(
        false,
        snapshotV1 === snapshotV2,
        "changed-source reload moves to a new snapshot"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          reloaded,
          snapshotV1,
          snapshotV2,
          output: await runWp43Tool(harness.tools, toolName, base),
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 12 - unchanged-source reload after a successful reload performs no teardown or reactivation",
    async () => {
      const report = newReport();
      const name = "wp43-reload-noop";
      const toolName = "wp43_reload_noop_tool";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      await harness.loader.enable(name);
      await writeGoodNested(directory, "v2");
      const reloaded = await harness.loader.reload(name);
      report.assertToBe(
        "tool-output-v2",
        await runWp43Tool(harness.tools, toolName, base),
        "successful baseline reload loads v2"
      );
      const snapshotV2 = moduleSnapshotRoot(harness.loader, name);
      const digestV2 = await packageSourceDigest(harness.loader, directory);
      report.assertToBe(
        digestV2,
        loaderReloadDigests(harness.loader).get(name),
        "successful reload seeds reloadDigests with v2 digest"
      );
      const toolBefore = harness.tools.get(toolName);
      report.assertToBeDefined(toolBefore, "tool registered before no-op reload");

      const internals = harness.loader as unknown as {
        activateInternalWithHandle: (...args: unknown[]) => Promise<unknown>;
        disableWithHandle: (...args: unknown[]) => Promise<unknown>;
      };
      const rawActivate = internals.activateInternalWithHandle;
      const rawDisable = internals.disableWithHandle;
      const boundActivate = rawActivate.bind(harness.loader);
      const boundDisable = rawDisable.bind(harness.loader);
      let activations = 0;
      let disables = 0;
      internals.activateInternalWithHandle = async (...args: unknown[]) => {
        activations += 1;
        return boundActivate(...args);
      };
      internals.disableWithHandle = async (...args: unknown[]) => {
        disables += 1;
        return boundDisable(...args);
      };
      const skipped = await (async () => {
        try {
          return await harness.loader.reload(name);
        } finally {
          internals.activateInternalWithHandle = rawActivate;
          internals.disableWithHandle = rawDisable;
        }
      })();

      report.assertToBe(true, skipped.enabled, "no-op reload keeps enabled");
      report.assertToBe("active", skipped.state, "no-op reload keeps active");
      report.assertToBe(undefined, skipped.error, "no-op reload no error");
      report.assertToBe(
        undefined,
        skipped.requiresRestart,
        "no-op reload no requiresRestart"
      );
      report.assertToBe(0, disables, "no-op reload does not disable runtime");
      report.assertToBe(
        0,
        activations,
        "no-op reload does not reactivate the plugin"
      );
      report.assertToBe(
        toolBefore,
        harness.tools.get(toolName),
        "no-op reload keeps the same tool instance"
      );
      report.assertToBe(
        snapshotV2,
        moduleSnapshotRoot(harness.loader, name),
        "no-op reload keeps the same module snapshot"
      );
      report.assertToBe(
        "tool-output-v2",
        await runWp43Tool(harness.tools, toolName, base),
        "no-op reload output stays v2"
      );
      report.assertToBe(
        digestV2,
        loaderReloadDigests(harness.loader).get(name),
        "no-op reload keeps the v2 digest guard"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          reloaded,
          skipped,
          activations,
          disables,
          snapshotV2,
          output: await runWp43Tool(harness.tools, toolName, base),
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 13 - logical source uninstall clears the reloadDigests entry",
    async () => {
      const report = newReport();
      const name = "wp43-digest-source-uninstall";
      const toolName = "wp43_digest_source_tool";
      const directory = await writeWp43Plugin(harness.sourceRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      await harness.loader.status();
      const enabled = await harness.loader.enable(name);
      report.assertToBe(true, enabled.enabled, "source plugin enabled");
      report.assertToBe(false, enabled.managed, "source plugin is not managed");
      const digest = await packageSourceDigest(harness.loader, directory);
      report.assertToBe(
        digest,
        loaderReloadDigests(harness.loader).get(name),
        "source plugin reload digest seeded"
      );

      const removed = await harness.loader.remove(name);
      report.assertToBe(
        true,
        removed.uninstalled,
        "source plugin logically uninstalled"
      );
      report.assertToBe(
        false,
        removed.managed,
        "source uninstall reported unmanaged"
      );
      report.assertToBe(
        false,
        removed.enabled,
        "source plugin disabled after uninstall"
      );
      report.assertToBe(
        false,
        loaderReloadDigests(harness.loader).has(name),
        "logical source uninstall clears reloadDigests entry"
      );
      report.assertToBe(
        undefined,
        moduleSnapshotRoot(harness.loader, name),
        "logical source uninstall clears the module snapshot"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { removed, digest },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 14 - managed remove clears the reloadDigests entry",
    async () => {
      const report = newReport();
      const name = "wp43-digest-managed-remove";
      const toolName = "wp43_digest_managed_tool";
      const npmRoot = join(base, "managed-root");
      const installRoot = join(base, "managed-install");
      await mkdir(npmRoot, { recursive: true });
      await mkdir(installRoot, { recursive: true });
      const directory = await writeWp43Plugin(npmRoot, name, {
        nestedValue: "v1",
        toolName,
      });
      const managedLoader = new PluginLoaderService();
      const managedInternals = managedLoader as unknown as {
        config?: Record<string, unknown>;
        installed?: Map<string, unknown>;
        installSources?: Map<string, unknown>;
        uninstalledNames?: Set<string>;
      };
      managedInternals.config = {};
      managedInternals.installed?.clear();
      managedInternals.installSources?.clear();
      managedInternals.uninstalledNames?.clear();
      managedLoader.initialize(
        {
          roots: [npmRoot],
          sourceRoots: [],
          pluginDirs: [],
          loadingMode: "npm",
          installRoot,
          enabled: [],
        },
        (plugin: InstalledPlugin): BundleContext =>
          ({
            plugin,
            tools: harness.tools,
            prompts: harness.prompts,
            skills: { registerProvider: () => () => undefined },
            effect: () => undefined,
          }) as unknown as BundleContext
      );
      await managedLoader.status();
      const enabled = await managedLoader.enable(name);
      report.assertToBe(true, enabled.enabled, "managed plugin enabled");
      report.assertToBe(true, enabled.managed, "npm-root plugin is managed");
      report.assertToBe(
        "tool-output-v1",
        await runWp43Tool(harness.tools, toolName, base),
        "managed plugin tool output v1"
      );
      const digest = await packageSourceDigest(managedLoader, directory);
      report.assertToBe(
        digest,
        loaderReloadDigests(managedLoader).get(name),
        "managed plugin reload digest seeded"
      );

      const removed = await managedLoader.remove(name);
      report.assertToBe(true, removed.managed, "managed remove reported managed");
      report.assertToBe(
        false,
        removed.enabled,
        "managed plugin disabled after remove"
      );
      report.assertToBe(
        false,
        loaderReloadDigests(managedLoader).has(name),
        "managed remove clears reloadDigests entry"
      );
      report.assertToBe(
        undefined,
        moduleSnapshotRoot(managedLoader, name),
        "managed remove clears the module snapshot"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { removed, digest },
      });
    }
  );
});
