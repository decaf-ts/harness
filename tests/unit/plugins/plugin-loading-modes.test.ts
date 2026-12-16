import "reflect-metadata";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { PluginLoadError } from "../../../src/shared/errors";
import { PluginLoaderService } from "../../../src/plugins/PluginLoaderService";
import type { BundleContext, InstalledPlugin } from "../../../src/plugins/types";
import { removeDir } from "../core/tools/support";
import {
  createPluginRoot,
  writeBundlePlugin,
  writeEntryPlugin,
} from "./fixture-support";

const CREATOR_PLUGIN = "@decaf-ts/harness-creator";

const factory = (plugin: InstalledPlugin): BundleContext =>
  ({
    plugin,
    tools: { register: () => () => undefined },
    prompts: {
      section: () => () => undefined,
      addContext: () => () => undefined,
      variable: () => () => undefined,
    },
    skills: { registerProvider: () => () => undefined },
  }) as unknown as BundleContext;

async function emptyRoot(base: string, name: string): Promise<string> {
  const root = join(base, name);
  await mkdir(root, { recursive: true });
  return root;
}

// `@service(...)` makes the loader a decaf singleton, so a fresh test case must
// clear the shared instance state before initializing it again.
function freshLoader(): PluginLoaderService {
  const loader = new PluginLoaderService();
  (loader as any).config = {};
  (loader as any).installed?.clear();
  (loader as any).installSources?.clear();
  return loader;
}

describe("PluginLoaderService loading modes", () => {
  let base: string;

  beforeEach(async () => {
    base = await createPluginRoot(".loader-modes-");
  });

  afterEach(async () => {
    await removeDir(base);
  });

  it("loads a compiled-source plugin in place without any npm module tree", async () => {
    const sourceRoot = await emptyRoot(base, "source");
    const directory = await writeBundlePlugin(sourceRoot, "source-plugin", {
      version: "1.0.0",
    });
    const emptyNpm = await emptyRoot(base, "npm-empty");

    const loader = freshLoader();
    loader.initialize(
      {
        sourceRoots: [sourceRoot],
        roots: [emptyNpm],
        installRoot: emptyNpm,
        loadingMode: "source",
        enabled: ["source-plugin"],
      },
      factory
    );

    expect(loader.loadingMode).toBe("source");
    const discovered = await loader.discover();
    const plugin = discovered.find((entry) => entry.name === "source-plugin");
    expect(plugin?.directory).toBe(directory);
    expect(plugin?.loadingMode).toBe("source");

    const status = (await loader.activateAll()).find(
      (entry) => entry.name === "source-plugin"
    );
    expect(status?.enabled).toBe(true);
    expect(status?.loadingMode).toBe("source");
  });

  it("loads a plugin from an npm-module root and labels it npm", async () => {
    const npmRoot = await emptyRoot(base, "npm");
    const directory = await writeBundlePlugin(npmRoot, "npm-plugin", {
      version: "2.0.0",
    });

    const loader = freshLoader();
    loader.initialize(
      {
        roots: [npmRoot],
        installRoot: npmRoot,
        loadingMode: "npm",
        enabled: ["npm-plugin"],
      },
      factory
    );

    expect(loader.loadingMode).toBe("npm");
    const plugin = (await loader.discover()).find(
      (entry) => entry.name === "npm-plugin"
    );
    expect(plugin?.directory).toBe(directory);
    expect(plugin?.loadingMode).toBe("npm");
  });

  it("auto-detects source mode when compiled-source roots are configured", async () => {
    const sourceRoot = await emptyRoot(base, "source");
    await writeBundlePlugin(sourceRoot, "auto-source-plugin");

    const loader = freshLoader();
    loader.initialize(
      { sourceRoots: [sourceRoot], roots: [sourceRoot], enabled: [] },
      factory
    );
    expect(loader.loadingMode).toBe("source");
    expect(loader.configSnapshot().sourceRoots).toContain(sourceRoot);
    expect(loader.configSnapshot().loadingMode).toBe("source");
  });

  it("keeps creator mode available in source mode", async () => {
    const sourceRoot = await emptyRoot(base, "source");
    await writeEntryPlugin(sourceRoot, CREATOR_PLUGIN, {
      id: "creator",
      capabilities: ["skills"],
      entrySource:
        'export const bundles = [{ name: "creator", register() {} }];\n',
    });
    const emptyNpm = await emptyRoot(base, "npm-empty");

    const loader = freshLoader();
    loader.initialize(
      {
        sourceRoots: [sourceRoot],
        roots: [emptyNpm],
        installRoot: emptyNpm,
        loadingMode: "source",
        enabled: [CREATOR_PLUGIN],
      },
      factory
    );

    const creator = (await loader.activateAll()).find(
      (entry) => entry.name === CREATOR_PLUGIN
    );
    expect(creator?.enabled).toBe(true);
    expect(creator?.loadingMode).toBe("source");
  });

  it("keeps creator mode unavailable in npm mode without failing boot", async () => {
    const npmRoot = await emptyRoot(base, "npm");
    await writeEntryPlugin(npmRoot, CREATOR_PLUGIN, {
      id: "creator",
      capabilities: ["skills"],
      entrySource:
        'export const bundles = [{ name: "creator", register() {} }];\n',
    });

    const loader = freshLoader();
    loader.initialize(
      {
        roots: [npmRoot],
        installRoot: npmRoot,
        loadingMode: "npm",
        enabled: [CREATOR_PLUGIN],
      },
      factory
    );

    // Boot activation must not throw and must not enable creator mode.
    const creator = (await loader.activateAll()).find(
      (entry) => entry.name === CREATOR_PLUGIN
    );
    expect(creator).toBeDefined();
    expect(creator?.enabled).toBe(false);
    expect(creator?.loadingMode).toBe("npm");
    expect(creator?.error).toBeUndefined();

    // An explicit enable still fails clearly, but boot already succeeded.
    await expect(loader.activate(CREATOR_PLUGIN)).rejects.toBeInstanceOf(
      PluginLoadError
    );
  });

  it("registers a local plugin directory in place instead of copying it", async () => {
    const source = await emptyRoot(base, "source-package");
    const directory = await writeBundlePlugin(source, "in-place-plugin");
    const installRoot = await emptyRoot(base, "install");

    const loader = freshLoader();
    loader.initialize(
      { roots: [installRoot], installRoot, loadingMode: "auto", enabled: [] },
      factory
    );

    const status = await loader.install(directory, { inPlace: true });
    expect(status.directory).toBe(directory);
    expect(status.loadingMode).toBe("source");
    expect(status.enabled).toBe(false);
    expect(loader.loadingMode).toBe("source");
    expect(loader.configSnapshot().sourceRoots).toContain(directory);
    expect(existsSync(join(installRoot, "in-place-plugin"))).toBe(false);
  });
});
