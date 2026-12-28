import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  PLUGIN_STOP_BUDGET_MS,
  PLUGIN_SWITCH_ANSWER_MS,
  PluginLoaderService,
} from "../../../src/backend/plugins/PluginLoaderService";
import type { BundleContext } from "../../../src/backend/plugins/types";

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

async function writePlugin(
  root: string,
  name: string,
  id: string,
  stateKey: string,
  bundleSource: string
): Promise<void> {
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
        decaf: { plugin: { apiVersion: 2, id, entry: "./bundle.mjs" } },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, "bundle.mjs"),
    `const state = globalThis[${JSON.stringify(stateKey)}];\n${bundleSource}`,
    "utf8"
  );
}

describe("plugin stop budget and interactive switch limit", () => {
  const roots: string[] = [];
  const keys: string[] = [];

  afterEach(async () => {
    for (const key of keys.splice(0)) delete (globalThis as Record<string, any>)[key];
    for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
  });

  it("answers a Settings switch within the short limit even when a disposer hangs", async () => {
    const root = join(tmpdir(), `harness-plugin-switch-${randomUUID()}`);
    roots.push(root);
    const pluginsRoot = join(root, "plugins");
    await mkdir(pluginsRoot, { recursive: true });
    const stateKey = `__pluginSwitch_${randomUUID()}`;
    keys.push(stateKey);
    (globalThis as Record<string, any>)[stateKey] = { order: [] };
    await writePlugin(
      pluginsRoot,
      "slow-switch-plugin",
      "slow-switch",
      stateKey,
      `export const bundles = [{
  name: "slow-switch",
  register(ctx) {
    ctx.effect(() => new Promise(() => undefined), { label: "hung", group: "slow" });
  },
}];`
    );
    const loader = new PluginLoaderService();
    loader.initialize({ roots: [pluginsRoot], installRoot: pluginsRoot, enabled: [] }, makeFactory());
    await loader.status();
    await loader.enable("slow-switch-plugin");

    const started = Date.now();
    const status = await loader.setEnabled("slow-switch-plugin", false);
    const elapsed = Date.now() - started;

    expect(status.enabled).toBe(false);
    expect(status.state).toBe("inactive");
    expect(elapsed).toBeLessThan(PLUGIN_SWITCH_ANSWER_MS + 1000);
    expect(status.unwindErrors?.some((entry) => entry.label === "hung")).toBe(true);
  });

  it("stops all plugins inside one shared budget, process owners first, without a hang blocking others", async () => {
    expect(PLUGIN_STOP_BUDGET_MS).toBeLessThan(20_000);
    const root = join(tmpdir(), `harness-plugin-budget-${randomUUID()}`);
    roots.push(root);
    const pluginsRoot = join(root, "plugins");
    await mkdir(pluginsRoot, { recursive: true });
    const stateKey = `__pluginBudget_${randomUUID()}`;
    keys.push(stateKey);
    const state = { order: [] as string[], started: [] as string[] };
    (globalThis as Record<string, any>)[stateKey] = state;

    await writePlugin(
      pluginsRoot,
      "a-slow-plugin",
      "slow",
      stateKey,
      `export const bundles = [{
  name: "slow",
  register(ctx) {
    ctx.effect(() => {
      state.started.push("slow");
      return new Promise(() => undefined);
    }, { label: "hung", group: "slow" });
  },
}];`
    );
    await writePlugin(
      pluginsRoot,
      "@decaf-ts/harness-terminal",
      "terminal",
      stateKey,
      `export const bundles = [{
  name: "terminal",
  register(ctx) {
    ctx.effect(async () => {
      state.started.push("terminal");
      await new Promise((resolve) => setTimeout(resolve, 40));
      state.order.push("terminal");
    }, { label: "terminal-process", group: "process" });
  },
}];`
    );
    await writePlugin(
      pluginsRoot,
      "z-normal-plugin",
      "normal",
      stateKey,
      `export const bundles = [{
  name: "normal",
  register(ctx) {
    ctx.effect(() => {
      state.started.push("normal");
      state.order.push("normal");
    }, { label: "normal", group: "normal" });
  },
}];`
    );

    const loader = new PluginLoaderService();
    loader.initialize({ roots: [pluginsRoot], installRoot: pluginsRoot, enabled: [] }, makeFactory());
    await loader.status();
    await loader.enable("a-slow-plugin");
    await loader.enable("@decaf-ts/harness-terminal");
    await loader.enable("z-normal-plugin");

    const started = Date.now();
    await loader.stopAllForShutdown(150);
    const elapsed = Date.now() - started;

    expect(elapsed).toBeLessThan(1200);
    expect(state.order).toContain("terminal");
    expect(state.order).toContain("normal");
    expect(state.started).toContain("terminal");
    expect(state.started).toContain("normal");
    expect(state.started).toContain("slow");
    const slow = (await loader.status()).find((entry) => entry.name === "a-slow-plugin");
    expect(slow?.enabled).toBe(false);
    expect(slow?.state).toBe("inactive");
  });
});
