import "reflect-metadata";
import {
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { HarnessRegistry } from "../../../src/backend/core/registry/HarnessRegistry";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type {
  BundleContext,
  InstalledPlugin,
} from "../../../src/backend/plugins/types";
import { removeDir, tempDir } from "../core/tools/support";
import { resetPluginLoader } from "./wp2-support";
import { describe, it, expect } from "vitest";

const PLUGIN_NAME = "snapshot-symlink-plugin";

interface Snapshot {
  root: string;
  digest: string;
  cacheRoot: string;
  packageRoot: string;
}

interface LoaderHarness {
  loader: PluginLoaderService;
  registry: HarnessRegistry;
  sourceRoot: string;
  installRoot: string;
  base: string;
}

interface SnapshotEntry {
  path: string;
  kind: "symlink" | "directory" | "file" | "other";
}

function isInside(parent: string, child: string): boolean {
  const relationship = relative(resolve(parent), resolve(child));
  return (
    relationship.length === 0 ||
    (!relationship.startsWith("..") && !relationship.startsWith(sep))
  );
}

async function walkSnapshot(
  root: string,
  prefix = ""
): Promise<SnapshotEntry[]> {
  const directory = prefix ? join(root, prefix) : root;
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name));
  const result: SnapshotEntry[] = [];
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    const info = await lstat(join(root, path));
    if (info.isSymbolicLink()) {
      result.push({ path, kind: "symlink" });
      continue;
    }
    if (info.isDirectory()) {
      result.push({ path, kind: "directory" });
      result.push(...(await walkSnapshot(root, path)));
      continue;
    }
    result.push({ path, kind: info.isFile() ? "file" : "other" });
  }
  return result;
}

async function createLoaderHarness(): Promise<LoaderHarness> {
  const base = await tempDir("harness-snapshot-symlink-");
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
      sourceRoots: [sourceRoot],
      loadingMode: "source",
      installRoot,
      enabled: [],
    },
    factory,
    registry
  );
  return { loader, registry, sourceRoot, installRoot, base };
}

async function writePluginPackage(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name: PLUGIN_NAME,
        version: "1.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: PLUGIN_NAME,
            capabilities: ["tools"],
            bundles: ["./bundle.mjs"],
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, "bundle.mjs"),
    `export const bundles = [{ name: "snapshot-symlink-bundle", register() {} }];\n`,
    "utf8"
  );
}

describe("plugin loader module snapshot symlink containment", () => {
  it("snapshots only regular entries and never follows symlinked files or directories", async () => {
    const harness = await createLoaderHarness();
    try {
      const outsideDirectory = join(harness.base, "outside");
      const secretText = `host-secret-${PLUGIN_NAME}-4b81c9`;
      const outsideSecretFile = join(outsideDirectory, "secret.txt");
      const outsideModuleFile = join(outsideDirectory, "outside-module.mjs");
      const outsideModuleSource = `export const outsideMarker = "outside-package-import";\n`;
      await mkdir(outsideDirectory, { recursive: true });
      await writeFile(outsideSecretFile, secretText, "utf8");
      await writeFile(outsideModuleFile, outsideModuleSource, "utf8");

      const pluginDirectory = join(harness.sourceRoot, PLUGIN_NAME);
      await writePluginPackage(pluginDirectory);
      const assetsDirectory = join(pluginDirectory, "assets");
      await mkdir(assetsDirectory, { recursive: true });
      await writeFile(
        join(assetsDirectory, "inside.txt"),
        "in-package asset\n",
        "utf8"
      );
      await symlink(assetsDirectory, join(pluginDirectory, "linked-assets"), "dir");
      await symlink(
        join(assetsDirectory, "inside.txt"),
        join(pluginDirectory, "linked-file.txt"),
        "file"
      );
      await symlink(
        outsideDirectory,
        join(pluginDirectory, "escaped-dir"),
        "dir"
      );
      await symlink(
        outsideSecretFile,
        join(pluginDirectory, "escaped-file.txt"),
        "file"
      );
      await symlink(
        outsideModuleFile,
        join(pluginDirectory, "escaped-module.mjs"),
        "file"
      );
      await symlink(".", join(pluginDirectory, "loop"), "dir");

      await harness.loader.status();
      const enabled = await harness.loader.enable(PLUGIN_NAME);
      expect(enabled.enabled).toBe(true);
      expect(enabled.error).toBeUndefined();

      const snapshots = (
        harness.loader as unknown as {
          moduleSnapshots: Map<string, Snapshot>;
        }
      ).moduleSnapshots;
      const snapshot = snapshots.get(PLUGIN_NAME);
      expect(snapshot).toBeDefined();
      const current = snapshot!;
      const cacheBase = join(harness.installRoot, "module-cache");
      expect(current.root).toContain("module-cache");
      expect(isInside(cacheBase, current.root)).toBe(true);
      expect(isInside(cacheBase, current.packageRoot)).toBe(true);
      expect(isInside(current.root, current.packageRoot)).toBe(true);
      expect(isInside(join(current.root, "fs"), current.packageRoot)).toBe(
        true
      );
      expect(
        isInside(cacheBase, await realpath(current.packageRoot))
      ).toBe(true);

      const entries = await walkSnapshot(current.root);
      expect(entries.filter((entry) => entry.kind === "symlink")).toEqual([]);
      expect(
        entries.some((entry) => entry.path.includes("escaped-"))
      ).toBe(false);
      expect(
        entries.some((entry) => entry.path.includes("linked-"))
      ).toBe(false);
      expect(entries.some((entry) => entry.path.endsWith("/loop"))).toBe(
        false
      );

      for (const entry of [
        "linked-assets",
        "linked-file.txt",
        "escaped-dir",
        "escaped-file.txt",
        "escaped-module.mjs",
        "loop",
      ]) {
        await expect(
          lstat(join(current.packageRoot, entry))
        ).rejects.toMatchObject({ code: "ENOENT" });
      }

      expect(
        await readFile(
          join(current.packageRoot, "assets", "inside.txt"),
          "utf8"
        )
      ).toBe("in-package asset\n");
      expect(await readFile(outsideSecretFile, "utf8")).toBe(secretText);
      expect(await readFile(outsideModuleFile, "utf8")).toBe(
        outsideModuleSource
      );

      const snapshotContents: string[] = [];
      for (const entry of entries) {
        if (entry.kind !== "file") continue;
        snapshotContents.push(
          await readFile(join(current.root, entry.path), "utf8")
        );
      }
      const combined = snapshotContents.join("\n");
      expect(combined).not.toContain(secretText);
      expect(combined).not.toContain("outside-package-import");
      expect(combined).toContain("in-package asset\n");
      expect(combined).toContain("snapshot-symlink-bundle");
    } finally {
      await removeDir(harness.base);
    }
  });
});
