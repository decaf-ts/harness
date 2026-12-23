import "reflect-metadata";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { CommandRegistry } from "../../../src/backend/plugins/commands/CommandRegistry";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";

export type Wp4PluginFormat = "esm" | "cjs";

export interface Wp4ToolPluginOptions {
  version: string;
  format: Wp4PluginFormat;
  nestedValue: string;
  toolName: string;
  failureMessage?: string;
  markerKey?: string;
  extraFile?: { name: string; content: string };
}

export interface Wp4Harness {
  loader: PluginLoaderService;
  tools: ToolRegistry;
  prompts: SystemPromptService;
  installRoot: string;
}

export type CorruptPackageKind = "malformed-json" | "missing-manifest";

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

export function createWp4Harness(installRoot: string): Wp4Harness {
  const tools = new ToolRegistry();
  tools.configure({
    guardMode: "auto",
    workspaceRoot: installRoot,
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
    { roots: [installRoot], installRoot, enabled: [] },
    factory
  );
  return { loader, tools, prompts, installRoot };
}

export async function writeWp4ToolPlugin(
  sourceRoot: string,
  name: string,
  options: Wp4ToolPluginOptions
): Promise<string> {
  const directory = join(sourceRoot, name);
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  const ext = options.format === "esm" ? "mjs" : "cjs";
  const entryFile = `entry.${ext}`;
  const nestedFile = `nested.${ext}`;
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: options.version,
        private: true,
        type: options.format === "esm" ? "module" : "commonjs",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: name,
            capabilities: ["tools"],
            entry: `./${entryFile}`,
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, nestedFile),
    options.format === "esm"
      ? `export const value = ${JSON.stringify(options.nestedValue)};\n`
      : `module.exports = { value: ${JSON.stringify(options.nestedValue)} };\n`,
    "utf8"
  );
  const markerLine = options.markerKey
    ? `globalThis[${JSON.stringify(options.markerKey)}] = "called";\n    `
    : "";
  const registerBody =
    options.failureMessage !== undefined
      ? `${markerLine}throw new Error(${JSON.stringify(options.failureMessage)});`
      : `ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(options.toolName)},
      description: "WP4 fixture tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() { return "tool-output-" + value; },
    }));`;
  const bundle = `{
    name: ${JSON.stringify(`${name}-bundle`)},
    register(ctx) {
      ${registerBody}
    },
  }`;
  if (options.format === "esm") {
    await writeFile(
      join(directory, entryFile),
      `import { value } from "./${nestedFile}";\nexport const bundles = [${bundle}];\n`,
      "utf8"
    );
  } else {
    await writeFile(
      join(directory, entryFile),
      `const { value } = require("./${nestedFile}");\nmodule.exports = { bundles: [${bundle}] };\n`,
      "utf8"
    );
  }
  if (options.extraFile) {
    await writeFile(
      join(directory, options.extraFile.name),
      options.extraFile.content,
      "utf8"
    );
  }
  return directory;
}

export async function writeCorruptPluginSource(
  sourceRoot: string,
  name: string,
  kind: CorruptPackageKind
): Promise<string> {
  const directory = join(sourceRoot, name);
  await mkdir(directory, { recursive: true });
  if (kind === "malformed-json") {
    await writeFile(
      join(directory, "package.json"),
      '{ "name": "' + name + '", "version": "2.0.0", ',
      "utf8"
    );
  } else {
    await writeFile(
      join(directory, "package.json"),
      JSON.stringify(
        {
          name,
          version: "2.0.0",
          private: true,
          type: "module",
        },
        null,
        2
      ),
      "utf8"
    );
  }
  return directory;
}

export async function runWp4Tool(
  tools: ToolRegistry,
  name: string,
  workspaceRoot: string
): Promise<string | undefined> {
  const tool = tools.get(name);
  if (!tool) return undefined;
  const output = await tool.execute(
    {},
    {
      sessionId: "wp4-tool-session",
      workspaceRoot,
      workingDirectory: workspaceRoot,
    }
  );
  return typeof output === "string" ? output : output.content;
}

export async function snapshotDigests(
  installRoot: string,
  name: string
): Promise<string[]> {
  const cacheRoot = join(installRoot, "module-cache", name);
  const entries = await readdir(cacheRoot, { withFileTypes: true }).catch(
    () => []
  );
  return entries
    .filter(
      (entry) =>
        entry.isDirectory() && !entry.name.startsWith(".staging-")
    )
    .map((entry) => entry.name)
    .sort();
}

export async function backupSnapshots(
  installRoot: string,
  name: string
): Promise<string[]> {
  const root = join(installRoot, ".backups", name);
  const entries = await readdir(root).catch(() => []);
  return entries.sort();
}

export async function stagingDirectories(
  installRoot: string
): Promise<string[]> {
  const entries = await readdir(installRoot).catch(() => []);
  return entries.filter((entry) => entry.startsWith(".staging-"));
}
