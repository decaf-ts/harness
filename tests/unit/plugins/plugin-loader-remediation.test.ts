import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  readdir,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { PluginLoadError } from "../../../src/shared/errors";
import { HarnessRegistry } from "../../../src/backend/core/registry/HarnessRegistry";
import { SkillRegistryService } from "../../../src/backend/core/skills/SkillRegistryService";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { HarnessInspectTool } from "../../../src/backend/plugins/tools/harness-inspect.tool";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";
import { removeDir, tempDir } from "../core/tools/support";
import { resetPluginLoader } from "./wp2-support";
import { describe, it, expect } from "vitest";

interface LoaderHarness {
  loader: PluginLoaderService;
  tools: ToolRegistry;
  prompts: SystemPromptService;
  contributions: ContributionRegistry;
  registry: HarnessRegistry;
  bus: EventBus;
  sourceRoot: string;
  installRoot: string;
  base: string;
}

function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

function obfuscatedSecret(secret: string): string {
  const markers = ["\u001b[31m", "\u0007"];
  const chunks = [
    secret.slice(0, 7),
    secret.slice(7, 15),
    secret.slice(15, 25),
    secret.slice(25),
  ].filter(Boolean);
  let output = chunks[0];
  for (let index = 1; index < chunks.length; index += 1) {
    output += markers[(index - 1) % markers.length];
    output += chunks[index];
  }
  return output;
}

function assertSanitized(
  value: unknown,
  secret: string,
  options: { bounded?: number; allowOmission?: boolean } = {}
): void {
  if (options.allowOmission && value === undefined) return;
  expect(typeof value).toBe("string");
  const text = value as string;
  if (options.bounded !== undefined) {
    expect(text.length).toBeLessThanOrEqual(options.bounded);
  }
  expect(text).toContain("[REDACTED]");
  expect(text).not.toContain(secret);
  expect(text).not.toContain(secret.slice(0, 17));
  expect(text).not.toContain("\u001b");
  expect(hasControlCharacters(text)).toBe(false);
}

async function createLoaderHarness(options: {
  loadingMode: "source" | "npm";
} = { loadingMode: "source" }): Promise<LoaderHarness> {
  const base = await tempDir("harness-remediation-");
  const sourceRoot = join(base, "source");
  const installRoot = join(base, "install");
  await mkdir(sourceRoot, { recursive: true });
  await mkdir(installRoot, { recursive: true });
  const tools = new ToolRegistry();
  tools.configure({ guardMode: "auto", workspaceRoot: base, maxConcurrent: 1 });
  const prompts = new SystemPromptService();
  const contributions = new ContributionRegistry();
  const registry = new HarnessRegistry();
  const bus = new EventBus();
  const loader = new PluginLoaderService();
  resetPluginLoader(loader);
  const factory = (plugin: InstalledPlugin): BundleContext =>
    ({
      plugin,
      tools,
      prompts,
      contributions,
      registry,
      bus,
      skills: { registerProvider: () => () => undefined },
      effect: () => undefined,
    }) as unknown as BundleContext;
  loader.initialize(
    {
      roots: [installRoot],
      ...(options.loadingMode === "source"
        ? { sourceRoots: [sourceRoot], loadingMode: "source" }
        : { loadingMode: "npm" }),
      installRoot,
      enabled: [],
    },
    factory,
    registry
  );
  return {
    loader,
    tools,
    prompts,
    contributions,
    registry,
    bus,
    sourceRoot,
    installRoot,
    base,
  };
}

async function writePluginPackage(
  directory: string,
  name: string,
  options: {
    capabilities?: string[];
    bundlePath?: string;
  } = {}
): Promise<void> {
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
            capabilities: options.capabilities ?? ["tools"],
            bundles: [options.bundlePath ?? "./bundle.mjs"],
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
}

async function runTool(
  tools: ToolRegistry,
  name: string,
  base: string
): Promise<string | undefined> {
  const tool = tools.get(name);
  if (!tool) return undefined;
  const output = await tool.execute(
    {},
    {
      sessionId: "remediation-session",
      workspaceRoot: base,
      workingDirectory: base,
    }
  );
  return typeof output === "string" ? output : output.content;
}

const D1_PLUGIN = "d1-mirrored-snapshot-plugin";
const D1_TOOL = "d1_snapshot_tool";

async function writeD1Fixture(
  base: string,
  sourceRoot: string,
  nestedValue: string
): Promise<void> {
  const pluginDirectory = join(sourceRoot, D1_PLUGIN);
  const hoistedDirectory = join(base, "node_modules", "d1-hoisted-dep");
  await mkdir(hoistedDirectory, { recursive: true });
  await writeFile(
    join(hoistedDirectory, "package.json"),
    JSON.stringify({
      name: "d1-hoisted-dep",
      version: "1.0.0",
      private: true,
      type: "module",
      main: "index.js",
    }),
    "utf8"
  );
  await writeFile(
    join(hoistedDirectory, "index.js"),
    `export const marker = "hoisted-v1";\n`,
    "utf8"
  );
  await writePluginPackage(pluginDirectory, D1_PLUGIN);
  await writeFile(
    join(pluginDirectory, "nested.mjs"),
    `export const value = ${JSON.stringify(nestedValue)};\n`,
    "utf8"
  );
  await writeFile(
    join(pluginDirectory, "bundle.mjs"),
    `import { marker } from "d1-hoisted-dep";
import { value } from "./nested.mjs";
export const bundles = [{
  name: "d1-bundle",
  register(ctx) {
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(D1_TOOL)},
      description: "D1 snapshot fixture tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() { return value + ":" + marker; },
    }));
  },
}];
`,
    "utf8"
  );
}

describe("plugin loader remediation regressions (D1, D2-loader, D4, D5-loader)", () => {
  it("D1: resolves package-relative imports and hoisted dependencies through the mirrored snapshot and keeps unique digest snapshots across reload", async () => {
    const harness = await createLoaderHarness({ loadingMode: "source" });
    try {
      await writeD1Fixture(harness.base, harness.sourceRoot, "nested-v1");
      await harness.loader.status();
      const enabled = await harness.loader.enable(D1_PLUGIN);
      expect(enabled.enabled).toBe(true);
      expect(enabled.error).toBeUndefined();
      expect(await runTool(harness.tools, D1_TOOL, harness.base)).toBe(
        "nested-v1:hoisted-v1"
      );

      const snapshots = (
        harness.loader as unknown as {
          moduleSnapshots: Map<
            string,
            { root: string; digest: string; packageRoot: string }
          >;
        }
      ).moduleSnapshots;
      const first = snapshots.get(D1_PLUGIN);
      expect(first).toBeDefined();
      expect(first!.packageRoot).not.toBe(first!.root);
      expect(first!.packageRoot.startsWith(join(first!.root, "fs"))).toBe(true);
      expect(first!.root).toContain("module-cache");

      await writeFile(
        join(harness.sourceRoot, D1_PLUGIN, "nested.mjs"),
        `export const value = "nested-v2";\n`,
        "utf8"
      );
      const reloaded = await harness.loader.reload(D1_PLUGIN);
      expect(reloaded.enabled).toBe(true);
      expect(reloaded.error).toBeUndefined();
      expect(await runTool(harness.tools, D1_TOOL, harness.base)).toBe(
        "nested-v2:hoisted-v1"
      );

      const second = snapshots.get(D1_PLUGIN);
      expect(second).toBeDefined();
      expect(second!.root).not.toBe(first!.root);
      expect(second!.digest).not.toBe(first!.digest);
      expect(second!.packageRoot).not.toBe(first!.packageRoot);
      expect(second!.packageRoot.startsWith(join(second!.root, "fs"))).toBe(
        true
      );
    } finally {
      await removeDir(harness.base);
    }
  });

  it("D2-loader: local install rejects symlink entries and symlink roots fail-closed leaving no target or staging copy", async () => {
    const harness = await createLoaderHarness({ loadingMode: "npm" });
    try {
      const hostFile = join(harness.base, "host-secret.txt");
      await writeFile(hostFile, "host secret contents", "utf8");
      const pluginName = `d2-symlink-plugin-${randomUUID().replace(/-/g, "").slice(0, 8)}`;
      const sourceDirectory = join(harness.base, "local-source", pluginName);
      await writePluginPackage(sourceDirectory, pluginName);
      await writeFile(
        join(sourceDirectory, "bundle.mjs"),
        `export const bundles = [{ name: "d2-bundle", register() {} }];\n`,
        "utf8"
      );
      await symlink(hostFile, join(sourceDirectory, "leak.txt"));

      const target = join(harness.installRoot, pluginName);
      const firstError = await harness.loader.install(sourceDirectory).catch(
        (error: unknown) => error
      );
      expect(firstError).toBeInstanceOf(PluginLoadError);
      expect((firstError as Error).message).toMatch(/symbolic link/i);
      await expect(lstat(target)).rejects.toMatchObject({ code: "ENOENT" });
      expect(
        (await readdir(harness.installRoot)).some(
          (entry) =>
            entry === pluginName ||
            entry.startsWith(".staging-") ||
            entry.startsWith(".bak-")
        )
      ).toBe(false);

      const linkedRoot = join(harness.base, "linked-plugin-root");
      await symlink(sourceDirectory, linkedRoot, "dir");
      const rootError = await harness.loader.install(linkedRoot).catch(
        (error: unknown) => error
      );
      expect(rootError).toBeInstanceOf(PluginLoadError);
      expect((rootError as Error).message).toMatch(/symbolic link/i);
      await expect(lstat(target)).rejects.toMatchObject({ code: "ENOENT" });
      expect(
        (await readdir(harness.installRoot)).some(
          (entry) =>
            entry === pluginName ||
            entry.startsWith(".staging-") ||
            entry.startsWith(".bak-")
        )
      ).toBe(false);
    } finally {
      await removeDir(harness.base);
    }
  });

  it("D4: validation and activation errors with ANSI/control-obfuscated secrets are sanitized in PluginStatus.error and harness_inspect", async () => {
    const harness = await createLoaderHarness({ loadingMode: "source" });
    try {
      const validationSecret = "sk-d4validation-0123456789abcdefXYZ";
      const activationSecret = "sk-d4activation-0123456789abcdefXYZ";
      const validationPlugin = `d4-validation-${randomUUID().replace(/-/g, "").slice(0, 8)}`;
      const activationPlugin = `d4-activation-${randomUUID().replace(/-/g, "").slice(0, 8)}`;

      const validationDirectory = join(harness.sourceRoot, validationPlugin);
      await writePluginPackage(validationDirectory, validationPlugin, {
        capabilities: [obfuscatedSecret(validationSecret)],
      });
      await writeFile(
        join(validationDirectory, "bundle.mjs"),
        `export const bundles = [{ name: "d4-validation-bundle", register() {} }];\n`,
        "utf8"
      );

      const activationDirectory = join(harness.sourceRoot, activationPlugin);
      await writePluginPackage(activationDirectory, activationPlugin);
      await writeFile(
        join(activationDirectory, "bundle.mjs"),
        `export const bundles = [{
  name: "d4-activation-bundle",
  register() {
    throw new Error(${JSON.stringify(
      `activation failed with ${obfuscatedSecret(activationSecret)}`
    )});
  },
}];\n`,
        "utf8"
      );

      await harness.loader.status();
      await expect(
        harness.loader.activate(validationPlugin)
      ).rejects.toBeInstanceOf(PluginLoadError);
      await expect(
        harness.loader.activate(activationPlugin)
      ).rejects.toBeInstanceOf(PluginLoadError);

      const statuses = await harness.loader.status();
      const validationStatus = statuses.find(
        (entry) => entry.name === validationPlugin
      );
      const activationStatus = statuses.find(
        (entry) => entry.name === activationPlugin
      );
      assertSanitized(validationStatus?.error, validationSecret);
      assertSanitized(activationStatus?.error, activationSecret);
      expect(JSON.stringify(validationStatus)).not.toContain(validationSecret);
      expect(JSON.stringify(activationStatus)).not.toContain(activationSecret);

      const tool = new HarnessInspectTool({
        registry: harness.registry,
        bus: harness.bus,
        tools: harness.tools,
        skills: new SkillRegistryService(),
        prompts: harness.prompts,
        plugins: harness.loader,
        contributions: harness.contributions,
      });
      const output = await tool.execute(
        { provider: "plugins", detail: "full" },
        {
          sessionId: "d4-inspect-session",
          workspaceRoot: harness.base,
          workingDirectory: harness.base,
        }
      );
      const snapshot = JSON.stringify(output.meta);
      expect(snapshot).not.toContain(validationSecret);
      expect(snapshot).not.toContain(activationSecret);
      expect(snapshot).not.toContain("d4validation");
      expect(snapshot).not.toContain("d4activation");
      expect(snapshot).not.toContain("\u001b");
      expect(snapshot).not.toContain("\u0007");
      const items = (output.meta as Record<string, any>).items as Array<
        Record<string, any>
      >;
      const validationItem = items.find(
        (item) => item.name === validationPlugin
      );
      const activationItem = items.find(
        (item) => item.name === activationPlugin
      );
      assertSanitized(validationItem?.error, validationSecret);
      assertSanitized(activationItem?.error, activationSecret);
    } finally {
      await removeDir(harness.base);
    }
  });

  it("D4: reload failure restartReason and error sanitize ANSI/control-obfuscated secrets before entering PluginStatus", async () => {
    const harness = await createLoaderHarness({ loadingMode: "source" });
    try {
      const secret = "sk-d4reload-0123456789abcdefghijXYZ";
      const name = `d4-reload-${randomUUID().replace(/-/g, "").slice(0, 8)}`;
      const toolName = "d4_reload_tool";
      const directory = join(harness.sourceRoot, name);
      await writePluginPackage(directory, name);
      await writeFile(
        join(directory, "bundle.mjs"),
        `export const bundles = [{
  name: "d4-reload-bundle",
  register(ctx) {
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(toolName)},
      description: "D4 reload fixture tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      async execute() { return "v1"; },
    }));
  },
}];\n`,
        "utf8"
      );
      await harness.loader.status();
      const enabled = await harness.loader.enable(name);
      expect(enabled.enabled).toBe(true);
      expect(await runTool(harness.tools, toolName, harness.base)).toBe("v1");

      await writeFile(
        join(directory, "bundle.mjs"),
        `export const bundles = [{
  name: "d4-reload-bundle",
  register() {
    throw new Error(${JSON.stringify(
      `reload failed with ${obfuscatedSecret(secret)}`
    )});
  },
}];\n`,
        "utf8"
      );
      const reloaded = await harness.loader.reload(name);
      expect(reloaded.requiresRestart).toBe(true);
      assertSanitized(reloaded.error, secret, { bounded: 500 });
      assertSanitized(reloaded.restartReason, secret, { bounded: 500 });
      const serialized = JSON.stringify(reloaded);
      expect(serialized).not.toContain(secret);
      expect(serialized).not.toContain("d4reload");
      expect(serialized).not.toContain("\u001b");
      expect(serialized).not.toContain("\u0007");
      expect(reloaded.enabled).toBe(true);
      expect(await runTool(harness.tools, toolName, harness.base)).toBe("v1");
    } finally {
      await removeDir(harness.base);
    }
  });

  it("D5-loader: sanitizeDiagnostic strips ANSI/control before redacting split secrets and still truncates to the bound", async () => {
    const base = await tempDir("harness-d5-loader-");
    try {
      const loader = new PluginLoaderService();
      resetPluginLoader(loader);
      const secret = "sk-d5loader-0123456789abcdefghij";
      const obfuscated = obfuscatedSecret(secret);
      loader.markRestartRequired(
        `diagnostic ${obfuscated} ${"q".repeat(900)}`
      );
      const restart = loader.restartStatus();
      expect(restart.requiresRestart).toBe(true);
      const reason = restart.restartReason;
      assertSanitized(reason, secret, { bounded: 500 });
      expect((reason as string).endsWith("\u2026")).toBe(true);

      loader.markRestartRequired(`short ${obfuscated}`);
      const shortReason = loader.restartStatus().restartReason;
      assertSanitized(shortReason, secret, { bounded: 500 });
      expect((shortReason as string).endsWith("\u2026")).toBe(false);
    } finally {
      await removeDir(base);
    }
  });
});
