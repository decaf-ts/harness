import "reflect-metadata";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { PluginLoadError } from "../../../src/shared/errors";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";
import { removeDir } from "../core/tools/support";
import { createPluginRoot, writeBundlePlugin } from "./fixture-support";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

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

describe("PluginLoaderService convenience behaviours (F7)", () => {
  let base: string;

  beforeEach(async () => {
    base = await createPluginRoot(".loader-convenience-");
  });

  afterEach(async () => {
    await removeDir(base);
  });

  it("does not silently re-point an enabled plugin when its directory is replaced by a same-name package", async () => {
    const name = "repoint-fixture";
    const rootA = join(base, "root-a");
    const rootB = join(base, "root-b");
    await mkdir(rootA, { recursive: true });
    await mkdir(rootB, { recursive: true });
    const originalDirectory = await writeBundlePlugin(rootA, name, {
      version: "1.0.0",
    });

    const loader = new PluginLoaderService();
    (loader as any).installed?.clear();
    (loader as any).installSources?.clear();
    (loader as any).config = {};
    loader.initialize(
      { roots: [rootA, rootB], installRoot: rootA, enabled: [name] },
      factory
    );
    const activated = (await loader.activateAll()).find(
      (entry) => entry.name === name
    );
    expect(activated?.enabled).toBe(true);
    expect(activated?.directory).toBe(originalDirectory);

    await removeDir(originalDirectory);
    const replacementDirectory = await writeBundlePlugin(rootB, name, {
      version: "2.0.0",
    });
    expect(replacementDirectory).not.toBe(originalDirectory);

    const status = (await loader.status()).find((entry) => entry.name === name);
    expect(status?.enabled).toBe(true);
    expect(status?.directory).toBe(originalDirectory);
    expect(status?.version).toBe("1.0.0");
    expect(status?.error).toBeDefined();
    expect(status?.error).toMatch(/refusing to re-point/i);
  });

  it("updates from name@<version> when no install source was recorded", async () => {
    const name = "update-fixture";
    const root = join(base, "plugins");
    const directory = await writeBundlePlugin(root, name, {
      version: "1.2.3",
    });

    const loader = new PluginLoaderService();
    (loader as any).installed?.clear();
    (loader as any).installSources?.clear();
    (loader as any).config = {};
    loader.initialize({ roots: [root], installRoot: root, enabled: [] }, factory);

    const captured: string[] = [];
    const originalInstall = (loader as any).installPackage;
    (loader as any).installPackage = vi.fn(
      async (spec: string): Promise<InstalledPlugin> => {
        captured.push(spec);
        return {
          name,
          version: "1.2.3",
          directory,
          manifest: { bundles: ["./bundle.mjs"] },
        };
      }
    );

    try {
      await loader.status();
      await loader.update(name);
    } finally {
      (loader as any).installPackage = originalInstall;
    }

    expect(captured).toEqual([`${name}@1.2.3`]);
    expect(captured[0]).not.toContain("@latest");
  });

  it.each([
    ["missing", null],
    ["malformed", {}],
  ])(
    "rejects a local install with a %s decaf.plugin manifest before placing any files",
    async (_label, plugin) => {
      const name = `invalid-manifest-${_label}`;
      const source = join(base, "source", name);

      await writeBundlePlugin(join(base, "source"), name, { plugin });
      const installRoot = join(base, "install");
      await mkdir(installRoot, { recursive: true });

      const loader = new PluginLoaderService();
      (loader as any).installed?.clear();
      (loader as any).installSources?.clear();
      (loader as any).config = {};
      loader.initialize(
        { roots: [installRoot], installRoot, enabled: [] },
        factory
      );

      await expect(loader.install(source)).rejects.toBeInstanceOf(
        PluginLoadError
      );
      expect(existsSync(join(installRoot, name))).toBe(false);
    }
  );
});
