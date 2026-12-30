import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type { BundleContext } from "../../../src/backend/plugins/types";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  tempDir,
  waitFor,
} from "../core/tools/support";
import { describe, beforeEach, afterEach, vi } from "vitest";

interface EffectState {
  order: string[];
  release?: () => void;
}

interface PluginFixtureOptions {
  bundleSource: string;
  stateKey: string;
  version?: string;
}

async function writeEffectPlugin(
  root: string,
  name: string,
  options: PluginFixtureOptions
): Promise<string> {
  const directory = join(root, name);
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: options.version ?? "1.0.0",
        private: true,
        type: "module",
        decaf: { plugin: { bundles: ["./bundle.mjs"] } },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, "bundle.mjs"),
    `const state = globalThis[${JSON.stringify(options.stateKey)}];
${options.bundleSource}`,
    "utf8"
  );
  return directory;
}

function makeFactory(): (plugin: { name: string }) => BundleContext {
  return (plugin) =>
    ({
      plugin,
      tools: { register: () => () => undefined },
      prompts: {
        section: () => () => undefined,
        addContext: () => () => undefined,
        variable: () => () => undefined,
      },
      skills: { registerProvider: () => () => undefined },
      effect: () => undefined,
    }) as unknown as BundleContext;
}

function captureConsoleErrors(): {
  lines: string[];
  restore: () => void;
} {
  const lines: string[] = [];
  const spy = vi
    .spyOn(console, "error")
    .mockImplementation((...args: unknown[]) => {
      lines.push(
        args
          .map((arg) => (typeof arg === "string" ? arg : String(arg)))
          .join(" ")
      );
    });
  return {
    lines,
    restore: () => spy.mockRestore(),
  };
}

describe("plugin effect lifecycle regression gaps (SAA-4818)", () => {
  const reporter = installReporter("unit-plugin-effect-lifecycle-regression");
  let base: string;
  let pluginsRoot: string;
  let loader: PluginLoaderService;

  beforeEach(async () => {
    base = await tempDir("harness-plugin-effects-regression-");
    pluginsRoot = join(base, "plugins");
    await mkdir(pluginsRoot, { recursive: true });
    loader = new PluginLoaderService();
    loader.initialize(
      { roots: [pluginsRoot], installRoot: pluginsRoot, enabled: [] },
      makeFactory()
    );
  });

  afterEach(async () => {
    await removeDir(base);
  });

  void itReportsOnFailure(
    "STEP 1 - each failing unwind disposer emits exactly one error log entry",
    async () => {
      const report = newReport();
      const name = "wp1-unwind-log-once";
      const stateKey = `__wp1UnwindLog_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
export const bundles = [{
  name: "wp1-unwind-log-bundle",
  register(ctx) {
    ctx.effect(() => {
      state.order.push("first");
    }, { label: "log-first", group: "logging" });
    ctx.effect(() => {
      state.order.push("log-sync-fail");
      throw new Error("sync log boom");
    }, { label: "log-sync-fail", group: "logging" });
    ctx.effect(async () => {
      state.order.push("log-async-fail");
      throw new Error("async log boom");
    }, { label: "log-async-fail", group: "logging" });
    ctx.effect(() => {
      state.order.push("last");
    }, { label: "log-last", group: "logging" });
  },
}];
`,
      });

      await loader.status();
      await loader.enable(name);

      const capture = captureConsoleErrors();
      let disabled: Awaited<ReturnType<PluginLoaderService["disable"]>>;
      try {
        disabled = await loader.disable(name);
      } finally {
        capture.restore();
      }

      report.assertToEqual(
        ["last", "log-async-fail", "log-sync-fail", "first"],
        [...state.order],
        "all disposers run in reverse order"
      );
      report.assertToBe(
        false,
        disabled.enabled,
        "plugin disabled after failing unwind"
      );
      const failures = disabled.unwindErrors ?? [];
      report.assertToBe(2, failures.length, "both unwind failures recorded");

      const unwindLogs = capture.lines.filter((line) =>
        line.includes("Failed to unwind registered effect")
      );
      report.assertToBe(
        2,
        unwindLogs.length,
        `one error log per failing disposer (captured: ${JSON.stringify(unwindLogs)})`
      );
      report.assertToBe(
        1,
        unwindLogs.filter((line) => line.includes('"log-sync-fail"')).length,
        `sync failing disposer logged exactly once (captured: ${JSON.stringify(unwindLogs)})`
      );
      report.assertToBe(
        1,
        unwindLogs.filter((line) => line.includes('"log-async-fail"')).length,
        `async failing disposer logged exactly once (captured: ${JSON.stringify(unwindLogs)})`
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: { failures, unwindLogs },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - discover prune awaits reverse-order async unwind before settling",
    async () => {
      const report = newReport();
      const name = "wp1-discover-prune";
      const stateKey = `__wp1Prune_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      const directory = await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
const gate = new Promise((resolve) => {
  state.release = resolve;
});
export const bundles = [{
  name: "wp1-prune-bundle",
  register(ctx) {
    ctx.effect(() => {
      state.order.push("sync-first");
    }, { label: "prune-sync-first", group: "prune" });
    ctx.effect(async () => {
      state.order.push("async-start");
      await gate;
      state.order.push("async-end");
    }, { label: "prune-async-middle", group: "prune" });
    ctx.effect(() => {
      state.order.push("sync-last");
    }, { label: "prune-sync-last", group: "prune" });
  },
}];
`,
      });

      await loader.status();
      const enabled = await loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin enabled before prune");
      report.assertToBe(
        3,
        enabled.effects?.length ?? 0,
        "three effects active before prune"
      );

      await rm(directory, { recursive: true, force: true });

      let settled = false;
      const discoverPromise = loader.discover().then((found) => {
        settled = true;
        return found;
      });

      await waitFor(
        async () => state.order.length,
        (count) => count >= 2
      );
      await sleep(25);

      report.assertToBe(
        false,
        settled,
        "discover does not settle before the async disposer resolves"
      );
      report.assertToEqual(
        ["sync-last", "async-start"],
        [...state.order],
        "prune unwinds in reverse order and pauses at the async disposer"
      );
      report.assertToBe(
        false,
        loader.isEnabled(name),
        "pruned plugin is not routable while its unwind is in progress"
      );

      state.release!();
      const found = await discoverPromise;
      report.assertToBe(true, settled, "discover settles after release");
      report.assertToEqual(
        ["sync-last", "async-start", "async-end", "sync-first"],
        [...state.order],
        "remaining sync disposer runs after the async disposer resolves"
      );
      report.assertToBe(
        undefined,
        found.find((plugin) => plugin.name === name),
        "vanished plugin no longer returned by discover"
      );
      report.assertToBe(
        undefined,
        loader.isEnabled(name),
        "pruned plugin removed from the installed map"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: { order: state.order, found: found.map((p) => p.name) },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - update awaits reverse-order async unwind across the v1 to v2 swap",
    async () => {
      const report = newReport();
      const name = "wp1-update-await";
      const stateKey = `__wp1Update_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;
      const sourceRoot = join(base, "source");

      const source = await writeEffectPlugin(sourceRoot, name, {
        stateKey,
        version: "1.0.0",
        bundleSource: `
const gate = new Promise((resolve) => {
  state.release = resolve;
});
export const bundles = [{
  name: "wp1-update-v1-bundle",
  register(ctx) {
    ctx.effect(() => {
      state.order.push("v1-sync-first");
    }, { label: "v1-sync-first", group: "update" });
    ctx.effect(async () => {
      state.order.push("v1-async-start");
      await gate;
      state.order.push("v1-async-end");
    }, { label: "v1-async-middle", group: "update" });
    ctx.effect(() => {
      state.order.push("v1-sync-last");
    }, { label: "v1-sync-last", group: "update" });
  },
}];
`,
      });

      const installed = await loader.install(source);
      report.assertToBe(name, installed.name, "local plugin installed");
      report.assertToBe(false, installed.enabled, "installed plugin disabled");

      const enabled = await loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin v1 enabled");

      await writeEffectPlugin(sourceRoot, name, {
        stateKey,
        version: "2.0.0",
        bundleSource: `
export const bundles = [{
  name: "wp1-update-v2-bundle",
  register(ctx) {
    state.order.push("v2-register");
    ctx.effect(() => {
      state.order.push("v2-dispose");
    }, { label: "v2-dispose", group: "update" });
  },
}];
`,
      });

      let settled = false;
      const updatePromise = loader.update(name).then((status) => {
        settled = true;
        return status;
      });

      await waitFor(
        async () => state.order.length,
        (count) => count >= 2
      );
      await sleep(25);

      report.assertToBe(
        false,
        settled,
        "update does not settle before the v1 async disposer resolves"
      );
      report.assertToEqual(
        ["v1-sync-last", "v1-async-start"],
        [...state.order],
        "update pauses inside v1 reverse-order unwind"
      );
      report.assertToBe(
        false,
        loader.isEnabled(name),
        "plugin is not routable while update unwinds v1"
      );
      const midStatus = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe(
        true,
        midStatus?.enabled,
        "status.enabled stays true until the update unwind drain completes"
      );

      state.release!();
      const updated = await updatePromise;
      report.assertToBe(true, settled, "update settles after release");
      report.assertToEqual(
        [
          "v1-sync-last",
          "v1-async-start",
          "v1-async-end",
          "v1-sync-first",
          "v2-register",
        ],
        [...state.order],
        "v1 unwinds in reverse order before v2 registers"
      );
      report.assertToBe(true, updated.enabled, "plugin v2 enabled after update");
      report.assertToBe("2.0.0", updated.version, "plugin v2 version reported");

      const disabled = await loader.disable(name);
      report.assertToBe(false, disabled.enabled, "plugin v2 disabled");
      report.assertToBe(
        true,
        state.order.includes("v2-dispose"),
        "v2 disposer ran on disable"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: { order: state.order, version: updated.version },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - failed activation records and logs a failing pending async disposer exactly once",
    async () => {
      const report = newReport();
      const name = "wp1-pending-failure";
      const stateKey = `__wp1PendingFail_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
export const bundles = [{
  name: "wp1-pending-failure-bundle",
  async register(ctx) {
    ctx.effect(() => {
      state.order.push("pending-first");
    }, { label: "pending-first", group: "activation-failure" });
    ctx.effect(async () => {
      state.order.push("pending-async-fail");
      throw new Error("pending async boom");
    }, { label: "pending-async-fail", group: "activation-failure" });
    ctx.effect(() => {
      state.order.push("pending-last");
    }, { label: "pending-last", group: "activation-failure" });
    throw new Error("activation boom");
  },
}];
`,
      });

      await loader.status();

      const capture = captureConsoleErrors();
      let rejected: unknown;
      try {
        await loader.enable(name);
      } catch (error) {
        rejected = error;
      } finally {
        capture.restore();
      }

      report.assertToBeDefined(rejected, "activation failure rejects");
      report.assertToEqual(
        ["pending-last", "pending-async-fail", "pending-first"],
        [...state.order],
        "remaining pending effects still unwind in reverse order"
      );

      const status = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe(false, status?.enabled === true, "plugin not enabled");
      report.assertToBe(
        undefined,
        status?.effects,
        "failed activation leaks no registered effects"
      );
      const failures = status?.unwindErrors ?? [];
      report.assertToBe(
        1,
        failures.length,
        "unwindErrors records the pending failure exactly once"
      );
      report.assertToEqual(
        { label: "pending-async-fail", message: "pending async boom" },
        {
          label: failures[0]?.label,
          message: failures[0]?.message,
        },
        "unwindErrors preserves label and message"
      );

      const unwindLogs = capture.lines.filter((line) =>
        line.includes("Failed to unwind in-flight effect")
      );
      report.assertToBe(
        1,
        unwindLogs.length,
        `pending failure logged exactly once (captured: ${JSON.stringify(unwindLogs)})`
      );
      report.assertToBe(
        1,
        unwindLogs.filter((line) => line.includes('"pending-async-fail"')).length,
        `log identifies the failing pending effect once (captured: ${JSON.stringify(unwindLogs)})`
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: { failures, unwindLogs, order: state.order },
      });
    }
  );
});
