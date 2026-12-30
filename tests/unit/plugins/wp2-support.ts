import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { HarnessRegistry } from "../../../src/backend/core/registry/HarnessRegistry";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { CommandRegistry } from "../../../src/backend/plugins/commands/CommandRegistry";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import type {
  BundleContext,
  InstalledPlugin,
} from "../../../src/backend/plugins/types";

export interface Wp2FixturePlugin {
  version?: string;
  id?: string;
  capabilities?: string[];
  dependsOn?: Record<string, string>;
  inject?: string[] | Record<string, boolean>;
  bundleSource: string;
  stateKey?: string;
}

export interface Wp2Harness {
  loader: PluginLoaderService;
  bus: EventBus;
  registry: HarnessRegistry;
  tools: ToolRegistry;
  prompts: SystemPromptService;
  contributions: ContributionRegistry;
}

export function uniqueName(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 10)}`;
}

export async function writeFixturePlugin(
  root: string,
  name: string,
  spec: Wp2FixturePlugin
): Promise<string> {
  const directory = join(root, name);
  await mkdir(directory, { recursive: true });
  const plugin: Record<string, unknown> = {
    apiVersion: 2,
    id: spec.id ?? name,
    capabilities: spec.capabilities ?? [],
    bundles: ["./bundle.mjs"],
  };
  if (spec.dependsOn) plugin.dependsOn = spec.dependsOn;
  if (spec.inject !== undefined) plugin.inject = spec.inject;
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: spec.version ?? "1.0.0",
        private: true,
        type: "module",
        decaf: { plugin },
      },
      null,
      2
    ),
    "utf8"
  );
  const preamble = spec.stateKey
    ? `const state = globalThis[${JSON.stringify(spec.stateKey)}];\n`
    : "";
  await writeFile(
    join(directory, "bundle.mjs"),
    `${preamble}${spec.bundleSource}`,
    "utf8"
  );
  return directory;
}

export function createWp2Harness(): Wp2Harness {
  const loader = new PluginLoaderService();
  resetPluginLoader(loader);
  const bus = new EventBus();
  bus.clear();
  const registry = new HarnessRegistry();
  const internalRegistry = registry as unknown as {
    providers?: Map<string, unknown>;
    serviceChangeListeners?: Set<unknown>;
  };
  internalRegistry.providers?.clear();
  internalRegistry.serviceChangeListeners?.clear();
  const tools = new ToolRegistry();
  const prompts = new SystemPromptService();
  const contributions = new ContributionRegistry(bus);
  return { loader, bus, registry, tools, prompts, contributions };
}

export function resetPluginLoader(loader: PluginLoaderService): void {
  const internal = loader as unknown as {
    unsubscribeServiceChanges?: () => void;
    registry?: unknown;
    config?: Record<string, unknown>;
    installed?: Map<string, unknown>;
    moduleSnapshots?: Map<string, unknown>;
    moduleCacheFiles?: Map<string, unknown>;
    installSources?: Map<string, unknown>;
    lifecycleLocks?: Map<string, unknown>;
    contributions?: unknown;
    commandHandlers?: unknown;
    contextFactory?: unknown;
    initialized?: boolean;
    resolvedLoadingMode?: string;
    reconciling?: unknown;
    reconcileRequested?: boolean;
  };
  internal.unsubscribeServiceChanges?.();
  internal.unsubscribeServiceChanges = undefined;
  internal.registry = undefined;
  internal.config = {};
  internal.installed?.clear();
  internal.moduleSnapshots?.clear();
  internal.moduleCacheFiles?.clear();
  internal.installSources?.clear();
  internal.lifecycleLocks?.clear();
  internal.contributions = new ContributionRegistry();
  internal.commandHandlers = new CommandRegistry();
  internal.contextFactory = undefined;
  internal.initialized = false;
  internal.resolvedLoadingMode = "npm";
  internal.reconciling = undefined;
  internal.reconcileRequested = false;
}

export function makeContextFactory(
  harness: Wp2Harness
): (plugin: InstalledPlugin) => BundleContext {
  return (plugin) =>
    ({
      plugin,
      context: undefined,
      bus: harness.bus,
      registry: harness.registry,
      sessions: undefined,
      tools: harness.tools,
      prompts: harness.prompts,
      skills: { registerProvider: () => () => undefined },
      skillCatalog: undefined,
      agents: undefined,
      llm: undefined,
      plugins: harness.loader,
      effect: () => undefined,
      registerModel: () => () => undefined,
    }) as unknown as BundleContext;
}

export async function cleanupWp2Harness(
  harness: Wp2Harness
): Promise<void> {
  try {
    const statuses = await harness.loader.status();
    for (const status of statuses) {
      if (status.enabled) {
        await harness.loader.disable(status.name).catch(() => undefined);
      }
    }
  } catch {
    // Best-effort cleanup must not mask the test outcome.
  }
  resetPluginLoader(harness.loader);
  const internalRegistry = harness.registry as unknown as {
    providers?: Map<string, unknown>;
    serviceChangeListeners?: Set<unknown>;
  };
  internalRegistry.providers?.clear();
  internalRegistry.serviceChangeListeners?.clear();
  harness.bus.clear();
}

export async function rejectionOf(
  action: () => Promise<unknown>
): Promise<unknown> {
  try {
    await action();
  } catch (error: unknown) {
    return error;
  }
  return undefined;
}

export function errorText(error: unknown): string {
  return error === undefined || error === null ? "" : String(error);
}
