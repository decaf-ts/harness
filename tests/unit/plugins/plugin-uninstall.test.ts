import "reflect-metadata";
import { access, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { PluginLoadError } from "../../../src/shared/errors";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";
import { removeDir, tempDir } from "../core/tools/support";
import { writeBundlePlugin } from "./fixture-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const PLUGIN_TOOL = "wp8_uninstall_probe_tool";
const PLUGIN_ROUTE = "/wp8-uninstall-probe";

const UNINSTALL_BUNDLE = `export const bundles = [{
  name: "wp8-uninstall-bundle",
  register(ctx) {
    ctx.effect(ctx.tools.register({
      name: "${PLUGIN_TOOL}",
      description: "WP8 source uninstall probe tool",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      requiresApproval: false,
      async execute() {
        return "wp8-uninstall-ok";
      },
    }));
    ctx.registerRoute({
      method: "get",
      path: "${PLUGIN_ROUTE}",
      handler() {},
    });
  },
}];
`;

function freshLoader(): PluginLoaderService {
  const loader = new PluginLoaderService();
  (loader as any).config = {};
  (loader as any).installed?.clear();
  (loader as any).installSources?.clear();
  (loader as any).uninstalledNames?.clear();
  return loader;
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

describe("source plugin logical uninstall (WP8.5)", () => {
  let base: string;

  beforeEach(async () => {
    base = await tempDir("harness-wp8-uninstall-");
  });

  afterEach(async () => {
    await removeDir(base);
  });

  function harness(options: {
    roots: string[];
    sourceRoots?: string[];
    loadingMode: "source" | "npm";
    enabled?: string[];
    uninstalled?: string[];
  }): {
    loader: PluginLoaderService;
    tools: ToolRegistry;
    routes: Map<string, any>;
  } {
    const tools = new ToolRegistry();
    tools.configure({ guardMode: "auto", workspaceRoot: base, maxConcurrent: 1 });
    const routes = new Map<string, any>();
    const bus = new EventBus();
    const factory = (plugin: InstalledPlugin): BundleContext =>
      ({
        plugin,
        bus,
        tools,
        prompts: {
          section: () => () => undefined,
          addContext: () => () => undefined,
          variable: () => () => undefined,
        },
        skills: { registerProvider: () => () => undefined },
        registerRoute: (route: any) => {
          routes.set(route.path, route);
          return () => routes.delete(route.path);
        },
        effect: () => undefined,
      }) as unknown as BundleContext;
    const loader = freshLoader();
    loader.initialize(
      {
        roots: options.roots,
        sourceRoots: options.sourceRoots,
        loadingMode: options.loadingMode,
        enabled: options.enabled ?? [],
        uninstalled: options.uninstalled ?? [],
      },
      factory
    );
    return { loader, tools, routes };
  }

  it("logically uninstalls a source plugin without deleting files, persists, and restores through install/enable", async () => {
    const name = "wp8-source-plugin";
    const sourceRoot = join(base, "source");
    const installRoot = join(base, "plugins");
    await mkdir(installRoot, { recursive: true });
    const directory = await writeBundlePlugin(sourceRoot, name, {
      version: "1.0.0",
      bundleSource: UNINSTALL_BUNDLE,
    });
    const persisted: Array<{ name: string; uninstalled: boolean }> = [];
    const { loader, tools, routes } = harness({
      roots: [installRoot],
      sourceRoots: [sourceRoot],
      loadingMode: "source",
      enabled: [name],
    });
    (loader as any).config = {
      ...(loader as any).config,
      persistUninstalled: async (
        pluginName: string,
        uninstalled: boolean
      ) => {
        persisted.push({ name: pluginName, uninstalled });
      },
    };

    const activated = await loader.activateAll();
    const active = activated.find((entry) => entry.name === name);
    expect(active?.enabled).toBe(true);
    expect(active?.managed).toBe(false);
    expect(tools.has(PLUGIN_TOOL)).toBe(true);
    expect(routes.has(PLUGIN_ROUTE)).toBe(true);

    const removed = await loader.remove(name);
    expect(removed.uninstalled).toBe(true);
    expect(removed.managed).toBe(false);
    expect(removed.enabled).toBe(false);
    expect(removed.state).toBe("inactive");
    expect(removed.bundles).toEqual([]);
    expect(tools.has(PLUGIN_TOOL)).toBe(false);
    expect(routes.has(PLUGIN_ROUTE)).toBe(false);
    expect(await pathExists(join(directory, "package.json"))).toBe(true);
    expect(await pathExists(join(directory, "bundle.mjs"))).toBe(true);
    expect(
      (await loader.status()).some((entry) => entry.name === name)
    ).toBe(false);
    expect(loader.configSnapshot().uninstalled).toContain(name);
    expect(persisted).toEqual([{ name, uninstalled: true }]);

    const rebootedPersist: Array<{ name: string; uninstalled: boolean }> = [];
    const reboot = harness({
      roots: [installRoot],
      sourceRoots: [sourceRoot],
      loadingMode: "source",
      enabled: [name],
      uninstalled: persisted
        .filter((entry) => entry.uninstalled)
        .map((entry) => entry.name),
    });
    (reboot.loader as any).config = {
      ...(reboot.loader as any).config,
      persistUninstalled: async (
        pluginName: string,
        uninstalled: boolean
      ) => {
        rebootedPersist.push({ name: pluginName, uninstalled });
      },
    };
    await reboot.loader.activateAll();
    expect(
      (await reboot.loader.status()).some((entry) => entry.name === name)
    ).toBe(false);
    expect(reboot.tools.has(PLUGIN_TOOL)).toBe(false);
    const enableError = await reboot.loader.enable(name).then(
      () => undefined,
      (caught: unknown) => caught
    );
    expect(enableError).toBeInstanceOf(PluginLoadError);

    const reinstalled = await reboot.loader.install(directory, {
      inPlace: true,
    });
    expect(reinstalled.name).toBe(name);
    expect(reinstalled.enabled).toBe(false);
    expect(reinstalled.managed).toBe(false);
    expect(rebootedPersist).toEqual([{ name, uninstalled: false }]);
    expect(reboot.loader.configSnapshot().uninstalled).not.toContain(name);

    const reenabled = await reboot.loader.enable(name);
    expect(reenabled.enabled).toBe(true);
    expect(reboot.tools.has(PLUGIN_TOOL)).toBe(true);
    expect(reboot.routes.has(PLUGIN_ROUTE)).toBe(true);
    await reboot.loader.disable(name);
  });

  it("still deletes a managed npm plugin on remove", async () => {
    const name = "wp8-managed-plugin";
    const npmRoot = join(base, "npm");
    const directory = await writeBundlePlugin(npmRoot, name, {
      version: "1.0.0",
      bundleSource: UNINSTALL_BUNDLE,
    });
    const persisted: boolean[] = [];
    const { loader, tools, routes } = harness({
      roots: [npmRoot],
      loadingMode: "npm",
      enabled: [name],
    });
    (loader as any).config = {
      ...(loader as any).config,
      persistUninstalled: async (_pluginName: string, uninstalled: boolean) => {
        persisted.push(uninstalled);
      },
    };
    const activated = await loader.activateAll();
    expect(activated.find((entry) => entry.name === name)?.managed).toBe(true);
    expect(tools.has(PLUGIN_TOOL)).toBe(true);

    const removed = await loader.remove(name);
    expect(removed.managed).toBe(true);
    expect(removed.uninstalled).toBeUndefined();
    expect(removed.enabled).toBe(false);
    expect(tools.has(PLUGIN_TOOL)).toBe(false);
    expect(routes.has(PLUGIN_ROUTE)).toBe(false);
    expect(await pathExists(directory)).toBe(false);
    expect(persisted).toEqual([]);
  });
});
