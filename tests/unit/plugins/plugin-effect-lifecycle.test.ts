import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type { BundleContext } from "../../../src/backend/plugins/types";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  tempDir,
  waitFor,
} from "../core/tools/support";
import { describe, beforeEach, afterEach } from "vitest";

interface EffectState {
  order: string[];
  release?: () => void;
}

interface PluginFixtureOptions {
  bundleSource: string;
  stateKey: string;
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
        version: "1.0.0",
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

describe("plugin effect lifecycle: async disposers, labels, and unwind diagnostics", () => {
  const reporter = installReporter("unit-plugin-effect-lifecycle");
  let base: string;
  let pluginsRoot: string;
  let loader: PluginLoaderService;

  beforeEach(async () => {
    base = await tempDir("harness-plugin-effects-unit-");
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
    "STEP 1 - awaits async disposers in reverse order across sync and async effects",
    async () => {
      const report = newReport();
      const name = "wp1-async-lifecycle";
      const stateKey = `__wp1Async_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
const gate = new Promise((resolve) => {
  state.release = resolve;
});
export const bundles = [{
  name: "wp1-async-bundle",
  register(ctx) {
    ctx.effect(() => {
      state.order.push("sync-first");
    }, { label: "sync-first", group: "lifecycle" });
    ctx.effect(async () => {
      state.order.push("async-start");
      await gate;
      state.order.push("async-end");
    }, { label: "async-middle", group: "lifecycle" });
    ctx.effect(() => {
      state.order.push("sync-last");
    }, { label: "sync-last", group: "lifecycle" });
  },
}];
`,
      });

      await loader.status();
      const enabled = await loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin enabled");
      report.assertToBe(
        3,
        enabled.effects?.length ?? 0,
        "three labelled effects reported"
      );

      let settled = false;
      const disablePromise = loader
        .disable(name)
        .then((status) => {
          settled = true;
          return status;
        });

      await waitFor(
        async () => state.order.length,
        (count) => count >= 2
      );

      report.assertToBe(
        false,
        settled,
        "disable waits for the async disposer before settling"
      );
      report.assertToBe(
        false,
        loader.isEnabled(name),
        "plugin stops being routable while disabling"
      );
      const midStatus = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe(
        true,
        midStatus?.enabled,
        "status.enabled stays true until the drain completes"
      );
      report.assertToEqual(
        ["sync-last", "async-start"],
        [...state.order],
        "reverse order reaches the async disposer and pauses on its promise"
      );

      state.release!();
      const disabled = await disablePromise;
      report.assertToBe(true, settled, "disable settles after release");
      report.assertToEqual(
        ["sync-last", "async-start", "async-end", "sync-first"],
        [...state.order],
        "remaining sync disposer runs after the async disposer settles"
      );
      report.assertToBe(false, disabled.enabled, "plugin disabled");
      report.assertToBe(
        undefined,
        disabled.effects,
        "disabled plugin has no active effects"
      );
      report.assertToBe(
        undefined,
        disabled.unwindErrors,
        "clean unwind records no errors"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report);
    }
  );

  void itReportsOnFailure(
    "STEP 2 - throwing and rejecting disposers do not block remaining effects and surface in unwindErrors",
    async () => {
      const report = newReport();
      const name = "wp1-failing-effects";
      const stateKey = `__wp1Failure_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
export const bundles = [{
  name: "wp1-failing-bundle",
  register(ctx) {
    ctx.effect(() => {
      state.order.push("first");
    }, { label: "first", group: "failures" });
    ctx.effect(() => {
      state.order.push("sync-fail");
      throw new Error("sync disposer boom");
    }, { label: "sync-fail", group: "failures" });
    ctx.effect(async () => {
      state.order.push("async-fail");
      throw new Error("async disposer boom");
    }, { label: "async-fail", group: "failures" });
    ctx.effect(() => {
      state.order.push("last");
    }, { label: "last", group: "failures" });
  },
}];
`,
      });

      await loader.status();
      await loader.enable(name);
      const disabled = await loader.disable(name);

      report.assertToEqual(
        ["last", "async-fail", "sync-fail", "first"],
        [...state.order],
        "every remaining disposer runs after sync throw and async rejection"
      );
      report.assertToBe(false, disabled.enabled, "plugin disabled");
      const failures = disabled.unwindErrors ?? [];
      report.assertToBe(2, failures.length, "both failures recorded");
      report.assertToEqual(
        [
          { label: "async-fail", message: "async disposer boom" },
          { label: "sync-fail", message: "sync disposer boom" },
        ],
        failures.map((failure) => ({
          label: failure.label,
          message: failure.message,
        })),
        "unwindErrors preserve labels and messages in unwind order"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report);
    }
  );

  void itReportsOnFailure(
    "STEP 3 - labelled and grouped effects appear in PluginStatus diagnostics",
    async () => {
      const report = newReport();
      const name = "wp1-labelled-tree";
      const stateKey = `__wp1Tree_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
export const bundles = [{
  name: "wp1-tree-bundle",
  register(ctx) {
    ctx.effect(() => undefined, { label: "route", group: "http/routes" });
    ctx.effect(() => undefined, { label: "route", group: "http/routes" });
    ctx.effect(() => undefined, { label: "listener", group: "events" });
    ctx.effect(() => undefined);
  },
}];
`,
      });

      await loader.status();
      const enabled = await loader.enable(name);
      report.assertToEqual(
        [
          { label: "route", group: "http/routes", count: 2 },
          { label: "listener", group: "events", count: 1 },
          { count: 1 },
        ],
        enabled.effects,
        "status reports labelled/grouped effect tree with counts"
      );

      const status = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToEqual(
        enabled.effects,
        status?.effects,
        "status snapshot preserves the effect tree"
      );

      const disabled = await loader.disable(name);
      report.assertToBe(
        undefined,
        disabled.effects,
        "effect tree clears after unwind"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report);
    }
  );

  void itReportsOnFailure(
    "STEP 4 - failed activation awaits and detaches pending async effects without leaks",
    async () => {
      const report = newReport();
      const name = "wp1-activation-failure";
      const stateKey = `__wp1Activation_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
export const bundles = [{
  name: "wp1-activation-failure-bundle",
  async register(ctx) {
    ctx.effect(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      state.order.push("pending-unwound");
    }, { label: "pending", group: "activation" });
    ctx.effect(() => {
      state.order.push("registered-unwound");
    }, { label: "registered", group: "activation" });
    throw new Error("activation boom");
  },
}];
`,
      });

      await loader.status();
      let rejected: unknown;
      try {
        await loader.enable(name);
      } catch (error) {
        rejected = error;
      }
      report.assertToBeDefined(rejected, "activation failure rejects");

      const status = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe(false, status?.enabled === true, "plugin not enabled");
      report.assertToBe(
        undefined,
        status?.effects,
        "failed activation leaks no registered effects"
      );
      report.assertToEqual(
        ["registered-unwound", "pending-unwound"],
        [...state.order],
        "failed activation awaits and unwinds pending effects in reverse order"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report);
    }
  );
});
