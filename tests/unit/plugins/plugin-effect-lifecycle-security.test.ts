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
  sleep,
  submitReport,
  tempDir,
  waitFor,
} from "../core/tools/support";
import { describe, beforeEach, afterEach, vi } from "vitest";

interface EffectState {
  order: string[];
  activations?: number;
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

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

describe("plugin effect lifecycle security remediation (SAA-4821)", () => {
  const reporter = installReporter(
    "unit-plugin-effect-lifecycle-security"
  );
  let base: string;
  let pluginsRoot: string;
  let loader: PluginLoaderService;

  beforeEach(async () => {
    base = await tempDir("harness-plugin-effects-security-");
    pluginsRoot = join(base, "plugins");
    await mkdir(pluginsRoot, { recursive: true });
    loader = new PluginLoaderService();
    loader.initialize(
      {
        roots: [pluginsRoot],
        installRoot: pluginsRoot,
        enabled: [],
        effectDisposeTimeoutMs: 0,
      },
      makeFactory()
    );
  });

  afterEach(async () => {
    await removeDir(base);
  });

  void itReportsOnFailure(
    "STEP 1 - a never-settling disposer times out once and remaining effects still drain",
    async () => {
      const report = newReport();
      const name = "wp1-timeout-disposer";
      const stateKey = `__wp1Timeout_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
export const bundles = [{
  name: "wp1-timeout-bundle",
  register(ctx) {
    ctx.effect(() => {
      state.order.push("first");
    }, { label: "timeout-first", group: "timeout" });
    ctx.effect(() => {
      state.order.push("hang-start");
      return new Promise(() => undefined);
    }, { label: "timeout-hang", group: "timeout" });
    ctx.effect(() => {
      state.order.push("last");
    }, { label: "timeout-last", group: "timeout" });
  },
}];
`,
      });

      loader.initialize(
        {
          roots: [pluginsRoot],
          installRoot: pluginsRoot,
          enabled: [],
          effectDisposeTimeoutMs: 40,
        },
        makeFactory()
      );
      await loader.status();
      const enabled = await loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin enabled");

      const capture = captureConsoleErrors();
      let disabled: Awaited<ReturnType<PluginLoaderService["disable"]>>;
      const started = Date.now();
      try {
        disabled = await loader.disable(name);
      } finally {
        capture.restore();
      }
      const elapsed = Date.now() - started;

      report.assertToBe(
        true,
        elapsed >= 20 && elapsed < 5000,
        `disable settles promptly after the configured timeout (elapsed ${elapsed}ms)`
      );
      report.assertToEqual(
        ["last", "hang-start", "first"],
        [...state.order],
        "remaining earlier effects still run in reverse order after the timeout"
      );
      report.assertToBe(
        false,
        disabled.enabled,
        "plugin disabled after a timed-out disposer"
      );
      report.assertToBe(
        undefined,
        disabled.effects,
        "timed-out effect stack is drained"
      );

      const failures = disabled.unwindErrors ?? [];
      report.assertToBe(1, failures.length, "one timeout failure recorded");
      report.assertToEqual(
        {
          label: "timeout-hang",
          message: "Disposer timed out after 40ms",
        },
        {
          label: failures[0]?.label,
          message: failures[0]?.message,
        },
        "unwindErrors record the label and timeout message"
      );

      const unwindLogs = capture.lines.filter((line) =>
        line.includes("Failed to unwind registered effect")
      );
      report.assertToBe(
        1,
        unwindLogs.length,
        `timeout logged exactly once (captured: ${JSON.stringify(unwindLogs)})`
      );
      report.assertToBe(
        true,
        unwindLogs[0]?.includes('"timeout-hang"') === true,
        "timeout log includes the effect label"
      );
      report.assertToBe(
        true,
        unwindLogs[0]?.includes("Disposer timed out after 40ms") === true,
        "timeout log includes the timeout message"
      );

      const statusEntry = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToEqual(
        failures,
        statusEntry?.unwindErrors ?? [],
        "status exposes the recorded timeout failure"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: { failures, unwindLogs, order: state.order, elapsed },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - concurrent disable calls serialize and the second waits for the first drain",
    async () => {
      const report = newReport();
      const name = "wp1-concurrent-disable";
      const stateKey = `__wp1ConcurrentDisable_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
const gate = new Promise((resolve) => {
  state.release = resolve;
});
export const bundles = [{
  name: "wp1-concurrent-disable-bundle",
  register(ctx) {
    ctx.effect(() => {
      state.order.push("sync-first");
    }, { label: "concurrent-first", group: "concurrency" });
    ctx.effect(async () => {
      state.order.push("async-start");
      await gate;
      state.order.push("async-end");
    }, { label: "concurrent-async", group: "concurrency" });
    ctx.effect(() => {
      state.order.push("sync-last");
    }, { label: "concurrent-last", group: "concurrency" });
  },
}];
`,
      });

      await loader.status();
      const enabled = await loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin enabled before disable");

      let firstSettled = false;
      let secondSettled = false;
      const first = loader.disable(name).then((status) => {
        firstSettled = true;
        return status;
      });
      const second = loader.disable(name).then((status) => {
        secondSettled = true;
        return status;
      });

      await waitFor(
        async () => state.order.length,
        (count) => count >= 2
      );
      await sleep(25);

      report.assertToBe(
        false,
        firstSettled,
        "first disable waits for the async disposer"
      );
      report.assertToBe(
        false,
        secondSettled,
        "second disable does not settle early while the first still drains"
      );
      report.assertToBe(
        false,
        loader.isEnabled(name),
        "plugin is not routable while disabling"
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
        "reverse order pauses on the gated async disposer"
      );

      state.release!();
      const [firstStatus, secondStatus] = await Promise.all([first, second]);

      report.assertToBe(
        true,
        firstSettled && secondSettled,
        "both disable calls settle after release"
      );
      report.assertToEqual(
        ["sync-last", "async-start", "async-end", "sync-first"],
        [...state.order],
        "disposers run exactly once in strict reverse order"
      );
      report.assertToBe(false, firstStatus.enabled, "first disable disables");
      report.assertToBe(false, secondStatus.enabled, "second disable disables");
      report.assertToBe(
        undefined,
        firstStatus.effects,
        "first disable reports no active effects"
      );
      report.assertToBe(
        undefined,
        secondStatus.effects,
        "second disable reports no active effects"
      );
      report.assertToBe(
        undefined,
        secondStatus.unwindErrors,
        "second disable is a clean idempotent drain"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: { order: state.order },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - concurrent enable waits for disable and re-activates with no no-op",
    async () => {
      const report = newReport();
      const name = "wp1-concurrent-enable";
      const stateKey = `__wp1ConcurrentEnable_${randomUUID()}`;
      const state: EffectState = { order: [], activations: 0 };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
const gate = new Promise((resolve) => {
  state.release = resolve;
});
export const bundles = [{
  name: "wp1-concurrent-enable-bundle",
  register(ctx) {
    state.activations += 1;
    const generation = state.activations;
    state.order.push("register-" + generation);
    ctx.effect(async () => {
      state.order.push("dispose-start-" + generation);
      if (generation === 1) await gate;
      state.order.push("dispose-end-" + generation);
    }, { label: "effect-" + generation, group: "concurrency" });
  },
}];
`,
      });

      await loader.status();
      const enabled = await loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin enabled first time");

      let disableSettled = false;
      let enableSettled = false;
      const disablePromise = loader.disable(name).then((status) => {
        disableSettled = true;
        return status;
      });

      await waitFor(
        async () => state.order.length,
        (count) => count >= 2
      );

      const enablePromise = loader.enable(name).then((status) => {
        enableSettled = true;
        return status;
      });
      await sleep(25);

      report.assertToBe(
        false,
        disableSettled,
        "disable is still waiting on the gated disposer"
      );
      report.assertToBe(
        false,
        enableSettled,
        "enable waits for the in-flight disable to finish"
      );
      report.assertToEqual(
        ["register-1", "dispose-start-1"],
        [...state.order],
        "enable does not re-activate while disable is still draining"
      );
      report.assertToBe(
        false,
        loader.isEnabled(name),
        "plugin is not routable while disabling"
      );
      const midStatus = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe(
        true,
        midStatus?.enabled,
        "status.enabled stays true until disable finishes"
      );

      state.release!();
      const [disabled, reenabled] = await Promise.all([
        disablePromise,
        enablePromise,
      ]);

      report.assertToBe(
        true,
        disableSettled && enableSettled,
        "both disable and enable settle after release"
      );
      report.assertToEqual(
        [
          "register-1",
          "dispose-start-1",
          "dispose-end-1",
          "register-2",
        ],
        [...state.order],
        "enable re-activates after disable completes instead of no-oping"
      );
      report.assertToBe(false, disabled.enabled, "first disable disables");
      report.assertToBe(
        true,
        reenabled.enabled,
        "queued enable re-activates the plugin"
      );
      report.assertToEqual(
        [{ label: "effect-2", group: "concurrency", count: 1 }],
        reenabled.effects,
        "re-activated plugin reports its new effect"
      );
      report.assertToBe(
        true,
        loader.isEnabled(name),
        "re-activated plugin is routable again"
      );

      await loader.disable(name);
      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: { order: state.order },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - concurrent update re-reads the queued disable and skips v2 module execution",
    async () => {
      const report = newReport();
      const name = "wp1-concurrent-update";
      const stateKey = `__wp1ConcurrentUpdate_${randomUUID()}`;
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
      await loader.enable(name);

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

      let disableSettled = false;
      let updateSettled = false;
      const disablePromise = loader.disable(name).then((status) => {
        disableSettled = true;
        return status;
      });
      await waitFor(
        async () => state.order.length,
        (count) => count >= 2
      );

      const updatePromise = loader.update(name).then((status) => {
        updateSettled = true;
        return status;
      });
      await sleep(25);

      report.assertToBe(
        false,
        disableSettled,
        "disable pauses on the v1 async disposer"
      );
      report.assertToBe(
        false,
        updateSettled,
        "update waits behind the in-flight disable"
      );

      state.release!();
      const [disabled, updated] = await Promise.all([
        disablePromise,
        updatePromise,
      ]);

      report.assertToEqual(
        [
          "v1-sync-last",
          "v1-async-start",
          "v1-async-end",
          "v1-sync-first",
        ],
        [...state.order],
        "update re-reads the queued disable and never executes the disabled v2 module"
      );
      report.assertToBe(false, disabled.enabled, "queued disable completed");
      report.assertToBe(
        false,
        updated.enabled,
        "update does not re-enable a plugin the queued disable disabled"
      );
      report.assertToBe("2.0.0", updated.version, "v2 was installed");
      report.assertToBe(
        "inactive",
        updated.state,
        "disabled update leaves the plugin inactive"
      );
      report.assertToBe(
        false,
        loader.isEnabled(name),
        "updated plugin stays non-routable"
      );
      report.assertToBe(
        undefined,
        updated.effects,
        "disabled plugin exposes no active effects"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: { order: state.order, version: updated.version },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - a disposer throwing an object with hostile toString drains safely with a fallback message",
    async () => {
      const report = newReport();
      const name = "wp1-hostile-disposer";
      const stateKey = `__wp1HostileDisposer_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
export const bundles = [{
  name: "wp1-hostile-disposer-bundle",
  register(ctx) {
    ctx.effect(() => {
      state.order.push("first");
    }, { label: "hostile-first", group: "errors" });
    ctx.effect(() => {
      state.order.push("hostile");
      throw {
        toString() {
          throw new Error("boom");
        },
      };
    }, { label: "hostile", group: "errors" });
    ctx.effect(() => {
      state.order.push("last");
    }, { label: "hostile-last", group: "errors" });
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
        ["last", "hostile", "first"],
        [...state.order],
        "cleanup continues past the hostile thrown object"
      );
      report.assertToBe(false, disabled.enabled, "plugin disabled");
      report.assertToBe(
        undefined,
        disabled.effects,
        "effect stack fully drained"
      );

      const failures = disabled.unwindErrors ?? [];
      report.assertToBe(1, failures.length, "one failure recorded");
      report.assertToEqual(
        { label: "hostile", message: "Unknown error" },
        {
          label: failures[0]?.label,
          message: failures[0]?.message,
        },
        "hostile error falls back to a safe message"
      );

      const unwindLogs = capture.lines.filter((line) =>
        line.includes("Failed to unwind registered effect")
      );
      report.assertToBe(
        1,
        unwindLogs.length,
        `hostile disposer logged exactly once (captured: ${JSON.stringify(unwindLogs)})`
      );
      report.assertToBe(
        true,
        unwindLogs[0]?.includes("Unknown error") === true,
        "log uses the safe fallback message"
      );

      const statusEntry = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToEqual(
        failures,
        statusEntry?.unwindErrors ?? [],
        "status exposes the safe failure detail"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: { failures, unwindLogs, order: state.order },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - activation failure from a hostile thrown object reports a safe error",
    async () => {
      const report = newReport();
      const name = "wp1-hostile-activation";
      const stateKey = `__wp1HostileActivation_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
export const bundles = [{
  name: "wp1-hostile-activation-bundle",
  register(ctx) {
    ctx.effect(() => {
      state.order.push("unwound");
    }, { label: "unwound", group: "errors" });
    throw {
      toString() {
        throw new Error("boom");
      },
    };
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
      const message =
        rejected instanceof Error
          ? rejected.message
          : String(rejected as { toString?: () => string });
      report.assertToBe(
        true,
        message.includes("Unknown error"),
        `activation failure detail uses the safe fallback (message: ${message})`
      );
      report.assertToBe(
        false,
        message.includes("boom"),
        "activation failure detail does not invoke the hostile toString"
      );
      report.assertToEqual(
        ["unwound"],
        [...state.order],
        "pending effects still unwind after a hostile activation error"
      );

      const statusEntry = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe(false, statusEntry?.enabled === true, "not enabled");
      report.assertToBe(
        true,
        statusEntry?.error?.includes("Unknown error") === true,
        "status error uses the safe fallback"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: { message, order: state.order },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - secret-shaped and oversized labels/groups/messages are redacted and bounded everywhere",
    async () => {
      const report = newReport();
      const name = "wp1-secret-diagnostics";
      const stateKey = `__wp1SecretDiagnostics_${randomUUID()}`;
      const state: EffectState = { order: [] };
      (globalThis as Record<string, any>)[stateKey] = state;

      const rawSecret = "sk-abcdefghijklmnopqrstuvwxyz0123456789";
      const rawPassword = "SuperSecretPassw0rd";
      const bearerLabel = `Bearer ${rawSecret}`;
      const dbGroup = `postgres://harnessuser:${rawPassword}@db.internal/harness`;
      const oversizedLabel = `safe-\u001b[31mred\nline\t${"x".repeat(200)}`;
      const oversizedFailLabel = `fail ${bearerLabel} ${"z".repeat(200)}`;
      const oversizedMessage = `${bearerLabel} ${dbGroup} ${"m".repeat(700)}`;

      await writeEffectPlugin(pluginsRoot, name, {
        stateKey,
        bundleSource: `
const bearerLabel = ${JSON.stringify(bearerLabel)};
const dbGroup = ${JSON.stringify(dbGroup)};
const oversizedLabel = ${JSON.stringify(oversizedLabel)};
const oversizedFailLabel = ${JSON.stringify(oversizedFailLabel)};
const oversizedMessage = ${JSON.stringify(oversizedMessage)};
export const bundles = [{
  name: "wp1-secret-diagnostics-bundle",
  register(ctx) {
    ctx.effect(() => undefined, { label: bearerLabel, group: dbGroup });
    ctx.effect(() => undefined, { label: oversizedLabel, group: "diagnostics" });
    ctx.effect(() => {
      state.order.push("secret-fail");
      throw new Error(oversizedMessage);
    }, { label: oversizedFailLabel, group: dbGroup });
  },
}];
`,
      });

      await loader.status();
      const enabled = await loader.enable(name);
      report.assertToBe(true, enabled.enabled, "plugin enabled");

      const effects = enabled.effects ?? [];
      report.assertToBe(3, effects.length, "three effect buckets reported");
      for (const effect of effects) {
        for (const [field, value] of [
          ["label", effect.label],
          ["group", effect.group],
        ] as const) {
          if (value === undefined) continue;
          report.assertToBe(
            true,
            value.length <= 128,
            `${field} is bounded to 128 chars (length ${value.length})`
          );
          report.assertToBe(
            false,
            hasControlCharacters(value),
            `${field} strips ANSI/control characters`
          );
          report.assertToBe(
            false,
            value.includes(rawSecret),
            `${field} does not leak the raw bearer token`
          );
          report.assertToBe(
            false,
            value.includes(rawPassword),
            `${field} does not leak the raw URL password`
          );
        }
      }

      const bearerSummary = effects.find(
        (effect) => effect.group?.includes("[REDACTED]") === true
      );
      report.assertToBeDefined(
        bearerSummary,
        "secret-shaped group is redacted in PluginStatus.effects"
      );
      report.assertToBe(
        true,
        bearerSummary?.label?.includes("[REDACTED]") === true,
        "secret-shaped label is redacted in PluginStatus.effects"
      );
      report.assertToBe(
        true,
        (bearerSummary?.label?.length ?? 0) <= 128 &&
          (bearerSummary?.group?.length ?? 0) <= 128,
        "redacted label and group stay bounded"
      );

      const oversizedSummary = effects.find(
        (effect) => effect.group === "diagnostics"
      );
      report.assertToBeDefined(
        oversizedSummary,
        "oversized label bucket present"
      );
      report.assertToBe(
        true,
        (oversizedSummary?.label?.length ?? 0) <= 128,
        "oversized label is bounded to 128 chars"
      );
      report.assertToBe(
        true,
        oversizedSummary?.label?.includes("safe-red line") === true,
        "control characters and ANSI escapes are stripped from the label"
      );
      report.assertToBe(
        true,
        oversizedSummary?.label?.endsWith("\u2026") === true,
        "oversized label is truncated with an ellipsis"
      );

      const statusEntry = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToEqual(
        effects,
        statusEntry?.effects,
        "status snapshot (GET /plugins source) exposes the redacted effects"
      );
      const enabledJson = JSON.stringify(statusEntry);
      report.assertToBe(
        false,
        enabledJson.includes(rawSecret),
        "status snapshot does not leak the raw bearer token"
      );
      report.assertToBe(
        false,
        enabledJson.includes(rawPassword),
        "status snapshot does not leak the raw URL password"
      );

      const capture = captureConsoleErrors();
      let disabled: Awaited<ReturnType<PluginLoaderService["disable"]>>;
      try {
        disabled = await loader.disable(name);
      } finally {
        capture.restore();
      }

      report.assertToBe(false, disabled.enabled, "plugin disabled");
      const failures = disabled.unwindErrors ?? [];
      report.assertToBe(1, failures.length, "failing disposer recorded");
      const failure = failures[0];
      report.assertToBe(
        true,
        (failure?.message.length ?? 0) <= 500,
        `unwind message bounded to 500 chars (length ${failure?.message.length})`
      );
      report.assertToBe(
        true,
        failure?.message.endsWith("\u2026") === true,
        "oversized unwind message is truncated with an ellipsis"
      );
      report.assertToBe(
        true,
        failure?.message.includes("[REDACTED]") === true,
        "unwind message contains the redaction marker"
      );
      report.assertToBe(
        false,
        failure?.message.includes(rawSecret) === true,
        "unwind message does not leak the raw bearer token"
      );
      report.assertToBe(
        false,
        failure?.message.includes(rawPassword) === true,
        "unwind message does not leak the raw URL password"
      );
      report.assertToBe(
        true,
        (failure?.label?.length ?? 0) <= 128,
        "unwind label bounded to 128 chars"
      );
      report.assertToBe(
        false,
        hasControlCharacters(failure?.label ?? ""),
        "unwind label has no ANSI/control characters"
      );
      report.assertToBe(
        false,
        failure?.label?.includes(rawSecret) === true,
        "unwind label does not leak the raw bearer token"
      );
      report.assertToBe(
        true,
        failure?.label?.includes("[REDACTED]") === true,
        "unwind label contains the redaction marker"
      );

      const postDisableStatus = (await loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToEqual(
        failures,
        postDisableStatus?.unwindErrors ?? [],
        "status unwindErrors match the redacted bounded failures"
      );
      const postDisableJson = JSON.stringify(postDisableStatus);
      report.assertToBe(
        false,
        postDisableJson.includes(rawSecret),
        "status unwindErrors do not leak the raw bearer token"
      );
      report.assertToBe(
        false,
        postDisableJson.includes(rawPassword),
        "status unwindErrors do not leak the raw URL password"
      );

      const unwindLogs = capture.lines.filter((line) =>
        line.includes("Failed to unwind registered effect")
      );
      report.assertToBe(
        1,
        unwindLogs.length,
        `secret failure logged once (captured: ${JSON.stringify(unwindLogs)})`
      );
      const logText = capture.lines.join("\n");
      report.assertToBe(
        false,
        logText.includes(rawSecret),
        "logs do not leak the raw bearer token"
      );
      report.assertToBe(
        false,
        logText.includes(rawPassword),
        "logs do not leak the raw URL password"
      );
      report.assertToBe(
        true,
        unwindLogs[0]?.includes("[REDACTED]") === true,
        "logs contain the redaction marker"
      );

      delete (globalThis as Record<string, any>)[stateKey];
      await submitReport(reporter, report, {
        status: 200,
        data: {
          effects,
          failures,
          unwindLogs,
          order: state.order,
        },
      });
    }
  );
});
