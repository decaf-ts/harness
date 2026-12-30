import "reflect-metadata";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { PluginWatcherService } from "../../../src/backend/plugins/PluginWatcherService";
import { CommandRegistry } from "../../../src/backend/plugins/commands/CommandRegistry";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import type {
  BundleContext,
  InstalledPlugin,
} from "../../../src/backend/plugins/types";

export interface Wp43Harness {
  loader: PluginLoaderService;
  watcher: PluginWatcherService;
  tools: ToolRegistry;
  prompts: SystemPromptService;
  base: string;
  sourceRoot: string;
  installRoot: string;
}

export interface Wp43PluginOptions {
  version?: string;
  nestedValue: string;
  toolName: string;
}

function resetLoader(loader: PluginLoaderService): void {
  const internal = loader as unknown as {
    unsubscribeServiceChanges?: () => void;
    registry?: unknown;
    config?: Record<string, unknown>;
    installed?: Map<string, unknown>;
    moduleSnapshots?: Map<string, unknown>;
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

export function resetWatcher(watcher: PluginWatcherService): void {
  const internal = watcher as unknown as {
    active?: boolean;
    roots?: string[];
    debounceMs?: number;
    loader?: unknown;
    options?: unknown;
    watchers?: Array<{ close?: () => void }>;
    ancestorWatchers?: Map<string, { close?: () => void }>;
    timers?: Map<string, ReturnType<typeof setTimeout>>;
    customTimers?: Map<string, ReturnType<typeof setTimeout>>;
    queues?: Map<string, Promise<void>>;
    queuedCounts?: Map<string, number>;
    reloads?: number;
    errors?: unknown[];
    lastReload?: unknown;
    drainPromise?: Promise<void>;
  };
  for (const timer of internal.timers?.values() ?? []) clearTimeout(timer);
  for (const timer of internal.customTimers?.values() ?? []) clearTimeout(timer);
  for (const entry of internal.watchers ?? []) {
    try {
      entry.close?.();
    } catch {
      // best effort cleanup
    }
  }
  for (const entry of internal.ancestorWatchers?.values() ?? []) {
    try {
      entry.close?.();
    } catch {
      // best effort cleanup
    }
  }
  internal.active = false;
  internal.roots = [];
  internal.debounceMs = 150;
  internal.loader = undefined;
  internal.options = undefined;
  internal.watchers = [];
  internal.ancestorWatchers?.clear();
  internal.timers?.clear();
  internal.customTimers?.clear();
  internal.queues?.clear();
  internal.queuedCounts?.clear();
  internal.reloads = 0;
  internal.errors = [];
  internal.lastReload = undefined;
  internal.drainPromise = Promise.resolve();
}

export async function createWp43Harness(base: string): Promise<Wp43Harness> {
  const sourceRoot = join(base, "source");
  const installRoot = join(base, "install");
  await mkdir(sourceRoot, { recursive: true });
  await mkdir(installRoot, { recursive: true });
  const tools = new ToolRegistry();
  tools.configure({
    guardMode: "auto",
    workspaceRoot: base,
    maxConcurrent: 1,
  });
  const prompts = new SystemPromptService();
  const loader = new PluginLoaderService();
  resetLoader(loader);
  const factory = (plugin: InstalledPlugin): BundleContext =>
    ({
      plugin,
      tools,
      prompts,
      skills: { registerProvider: () => () => undefined },
      effect: () => undefined,
    }) as unknown as BundleContext;
  loader.initialize(
    {
      roots: [installRoot],
      sourceRoots: [sourceRoot],
      pluginDirs: [],
      loadingMode: "source",
      installRoot,
      enabled: [],
    },
    factory
  );
  const watcher = new PluginWatcherService();
  resetWatcher(watcher);
  return { loader, watcher, tools, prompts, base, sourceRoot, installRoot };
}

export async function writeWp43Plugin(
  sourceRoot: string,
  name: string,
  options: Wp43PluginOptions
): Promise<string> {
  const directory = join(sourceRoot, name);
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: options.version ?? "1.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: name,
            capabilities: ["tools"],
            entry: "./entry.mjs",
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeGoodNested(directory, options.nestedValue);
  await writeGoodEntry(directory, name, options.toolName);
  return directory;
}

export async function writeGoodNested(
  directory: string,
  nestedValue: string
): Promise<void> {
  await writeFile(
    join(directory, "nested.mjs"),
    `export const value = ${JSON.stringify(nestedValue)};\n`,
    "utf8"
  );
}

export async function writeSyntaxBrokenNested(
  directory: string
): Promise<void> {
  await writeFile(join(directory, "nested.mjs"), "export const value = ;\n", "utf8");
}

export async function writeGoodEntry(
  directory: string,
  name: string,
  toolName: string
): Promise<void> {
  const source = `import { value } from "./nested.mjs";
const parameters = { type: "object", properties: {}, additionalProperties: false };
const description = "WP4.3 hot reload fixture tool";
export const bundles = [{
  name: ${JSON.stringify(`${name}-bundle`)},
  register(ctx) {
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

export async function writeFailingEntry(
  directory: string,
  name: string,
  failureMessage: string
): Promise<void> {
  const source = `import { value } from "./nested.mjs";
export const bundles = [{
  name: ${JSON.stringify(`${name}-bundle`)},
  register() {
    void value;
    throw new Error(${JSON.stringify(failureMessage)});
  },
}];
`;
  await writeFile(join(directory, "entry.mjs"), source, "utf8");
}

export async function runWp43Tool(
  tools: ToolRegistry,
  name: string,
  workspaceRoot: string
): Promise<string | undefined> {
  const tool = tools.get(name);
  if (!tool) return undefined;
  const output = await tool.execute(
    {},
    {
      sessionId: "wp43-tool-session",
      workspaceRoot,
      workingDirectory: workspaceRoot,
    }
  );
  return typeof output === "string" ? output : output.content;
}

export function moduleSnapshotRoot(
  loader: PluginLoaderService,
  name: string
): string | undefined {
  return (
    loader as unknown as {
      moduleSnapshots?: Map<string, { root: string }>;
    }
  ).moduleSnapshots?.get(name)?.root;
}
