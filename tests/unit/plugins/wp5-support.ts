import "reflect-metadata";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type {
  BundleContext,
  InstalledPlugin,
} from "../../../src/backend/plugins/types";
import { removeDir, tempDir } from "../core/tools/support";
import {
  cleanupWp2Harness,
  createWp2Harness,
  makeContextFactory,
  type Wp2Harness,
} from "./wp2-support";

export interface Wp5BaseServices {
  tools: Record<string, any>;
  prompts: Record<string, any>;
  llm: Record<string, any>;
  sessions: Record<string, any>;
  agents: Record<string, any>;
}

export interface Wp5Harness extends Wp2Harness {
  base: string;
  pluginsRoot: string;
  installRoot: string;
  baseServices: Wp5BaseServices;
  factory: (plugin: InstalledPlugin) => BundleContext;
}

function createBaseServices(): Wp5BaseServices {
  return {
    tools: {
      marker: "base-tools",
      list: () => [{ name: "base_tool" }],
      get: (name: string) => (name === "base_tool" ? { name } : undefined),
      has: (name: string) => name === "base_tool",
      register: () => () => undefined,
      configure: () => undefined,
    },
    prompts: {
      marker: "base-prompts",
      listSections: () => [{ name: "base:prompt", order: 0 }],
      section: () => () => undefined,
      addContext: () => () => undefined,
      variable: () => () => undefined,
    },
    llm: {
      marker: "base-llm",
      models: () => ["base-model"],
      select: () => ({ provider: "base", model: "base-model" }),
      registerProvider: () => () => undefined,
    },
    sessions: {
      marker: "base-sessions",
    },
    agents: {
      marker: "base-agents",
    },
  };
}

export async function createWp5Harness(): Promise<Wp5Harness> {
  const base = await tempDir("harness-wp5-");
  const pluginsRoot = join(base, "plugins");
  const installRoot = join(base, "install");
  await mkdir(pluginsRoot, { recursive: true });
  await mkdir(installRoot, { recursive: true });
  const harness = createWp2Harness();
  const baseServices = createBaseServices();
  const baseFactory = makeContextFactory(harness);
  const factory = (plugin: InstalledPlugin): BundleContext =>
    ({
      ...baseFactory(plugin),
      ...baseServices,
    }) as BundleContext;
  return Object.assign(harness, {
    base,
    pluginsRoot,
    installRoot,
    baseServices,
    factory,
  });
}

export async function initializeWp5Harness(
  harness: Wp5Harness,
  enabled: string[] = []
): Promise<void> {
  harness.loader.initialize(
    {
      roots: [harness.pluginsRoot],
      installRoot: harness.installRoot,
      enabled,
      contributions: harness.contributions,
    },
    harness.factory,
    harness.registry
  );
  await harness.loader.status();
}

export async function cleanupWp5Harness(
  harness: Wp5Harness
): Promise<void> {
  await cleanupWp2Harness(harness);
  harness.registry.clearSeams();
  await removeDir(harness.base);
}
