import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";
import { removeDir, tempDir, waitFor } from "../core/tools/support";
import { resetPluginLoader } from "./wp2-support";
import { describe, it, expect } from "vitest";

interface LockHarness {
  loader: PluginLoaderService;
  sourceRoot: string;
  installRoot: string;
  base: string;
}

interface LockState {
  order: string[];
  disablePromise?: Promise<void>;
  finalStatus?: { enabled: boolean; state: string };
  error?: string;
}

async function createLockHarness(): Promise<LockHarness> {
  const base = await tempDir("harness-d7-");
  const sourceRoot = join(base, "source");
  const installRoot = join(base, "install");
  await mkdir(sourceRoot, { recursive: true });
  await mkdir(installRoot, { recursive: true });
  const tools = new ToolRegistry();
  tools.configure({ guardMode: "auto", workspaceRoot: base, maxConcurrent: 1 });
  const prompts = new SystemPromptService();
  const contributions = new ContributionRegistry();
  const loader = new PluginLoaderService();
  resetPluginLoader(loader);
  const factory = (plugin: InstalledPlugin): BundleContext =>
    ({
      plugin,
      tools,
      prompts,
      contributions,
      registry: undefined,
      skills: { registerProvider: () => () => undefined },
      plugins: loader,
      effect: () => undefined,
    }) as unknown as BundleContext;
  loader.initialize(
    {
      roots: [installRoot],
      sourceRoots: [sourceRoot],
      loadingMode: "source",
      installRoot,
      enabled: [],
    },
    factory
  );
  return { loader, sourceRoot, installRoot, base };
}

function timerPluginSource(name: string, stateKey: string): string {
  return `const state = globalThis[${JSON.stringify(stateKey)}];
export const bundles = [{
  name: ${JSON.stringify(`${name}-bundle`)},
  async register(ctx) {
    state.order.push("register-start");
    ctx.effect(() => {
      state.order.push("unwound");
    }, { label: "d7-timer-effect" });
    setTimeout(() => {
      state.order.push("timer-fired");
      state.disablePromise = ctx.plugins
        .setEnabled(${JSON.stringify(name)}, false)
        .then((status) => {
          state.order.push("disable-done");
          state.finalStatus = { enabled: status.enabled, state: status.state };
        }, (error) => {
          state.error = String(error);
        });
    }, 0);
    await new Promise((resolve) => setTimeout(resolve, 80));
    state.order.push("register-end");
  },
}];
`;
}

function eventPluginSource(name: string, stateKey: string): string {
  return `const state = globalThis[${JSON.stringify(stateKey)}];
export const bundles = [{
  name: ${JSON.stringify(`${name}-event-bundle`)},
  async register(ctx) {
    state.order.push("register-start");
    ctx.effect(() => {
      state.order.push("unwound");
    }, { label: "d7-event-effect" });
    state.emitter.once("d7-during-activation", () => {
      state.order.push("event-handler-fired");
      state.disablePromise = ctx.plugins
        .setEnabled(${JSON.stringify(name)}, false)
        .then((status) => {
          state.order.push("disable-done");
          state.finalStatus = { enabled: status.enabled, state: status.state };
        }, (error) => {
          state.error = String(error);
        });
    });
    state.emitter.emit("d7-during-activation");
    await new Promise((resolve) => setTimeout(resolve, 80));
    state.order.push("register-end");
  },
}];
`;
}

async function writeLockPlugin(
  sourceRoot: string,
  name: string,
  source: string
): Promise<string> {
  const directory = join(sourceRoot, name);
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: "1.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: name,
            capabilities: ["services"],
            bundles: ["./bundle.mjs"],
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(join(directory, "bundle.mjs"), source, "utf8");
  return directory;
}

async function waitForDisable(state: LockState): Promise<void> {
  await waitFor(
    async () => ({ promise: state.disablePromise }),
    (value) => value.promise !== undefined,
    3000,
    10
  );
  await state.disablePromise;
}

describe("plugin lifecycle lock serialization for detached callbacks (D7)", () => {
  it("a detached timer that disables during activation waits for activation to finish instead of reentering", async () => {
    const harness = await createLockHarness();
    try {
      const name = `d7-timer-${randomUUID().replace(/-/g, "").slice(0, 8)}`;
      const stateKey = `__d7Timer_${randomUUID()}`;
      const state: LockState = { order: [] };
      (globalThis as Record<string, unknown>)[stateKey] = state;
      await writeLockPlugin(
        harness.sourceRoot,
        name,
        timerPluginSource(name, stateKey)
      );

      await harness.loader.status();
      await harness.loader.enable(name);
      await waitForDisable(state);

      expect(state.error).toBeUndefined();
      const order = state.order;
      expect(order).toContain("register-start");
      expect(order).toContain("timer-fired");
      expect(order).toContain("register-end");
      expect(order).toContain("unwound");
      expect(order).toContain("disable-done");
      expect(order.indexOf("timer-fired")).toBeLessThan(
        order.indexOf("register-end")
      );
      expect(order.indexOf("register-end")).toBeLessThan(
        order.indexOf("unwound")
      );
      expect(order.indexOf("unwound")).toBeLessThan(
        order.indexOf("disable-done")
      );
      expect(state.finalStatus).toEqual({ enabled: false, state: "inactive" });
      const status = (await harness.loader.status()).find(
        (entry) => entry.name === name
      );
      expect(status?.enabled).toBe(false);
      expect(status?.state).toBe("inactive");
    } finally {
      for (const key of Object.keys(globalThis)) {
        if (key.startsWith("__d7Timer_")) {
          delete (globalThis as Record<string, unknown>)[key];
        }
      }
      await removeDir(harness.base);
    }
  });

  it("an event handler that disables during activation waits for activation to finish instead of reentering", async () => {
    const harness = await createLockHarness();
    try {
      const name = `d7-event-${randomUUID().replace(/-/g, "").slice(0, 8)}`;
      const stateKey = `__d7Event_${randomUUID()}`;
      const state: LockState = { order: [] };
      const emitter = new EventEmitter();
      (state as LockState & { emitter: EventEmitter }).emitter = emitter;
      (globalThis as Record<string, unknown>)[stateKey] = state;
      await writeLockPlugin(
        harness.sourceRoot,
        name,
        eventPluginSource(name, stateKey)
      );

      await harness.loader.status();
      await harness.loader.enable(name);
      await waitForDisable(state);

      expect(state.error).toBeUndefined();
      const order = state.order;
      expect(order).toContain("event-handler-fired");
      expect(order).toContain("register-end");
      expect(order).toContain("unwound");
      expect(order).toContain("disable-done");
      expect(order.indexOf("event-handler-fired")).toBeLessThan(
        order.indexOf("register-end")
      );
      expect(order.indexOf("register-end")).toBeLessThan(
        order.indexOf("unwound")
      );
      expect(order.indexOf("unwound")).toBeLessThan(
        order.indexOf("disable-done")
      );
      expect(state.finalStatus).toEqual({ enabled: false, state: "inactive" });
      const status = (await harness.loader.status()).find(
        (entry) => entry.name === name
      );
      expect(status?.enabled).toBe(false);
      expect(status?.state).toBe("inactive");
    } finally {
      for (const key of Object.keys(globalThis)) {
        if (key.startsWith("__d7Event_")) {
          delete (globalThis as Record<string, unknown>)[key];
        }
      }
      await removeDir(harness.base);
    }
  });
});
