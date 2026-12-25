import "reflect-metadata";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { HarnessRegistry } from "../../../src/backend/core/registry/HarnessRegistry";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";
import { removeDir, tempDir } from "../core/tools/support";
import { resetPluginLoader } from "./wp2-support";
import { describe, it, expect } from "vitest";

interface LoaderHarness {
  loader: PluginLoaderService;
  registry: HarnessRegistry;
  sourceRoot: string;
  installRoot: string;
  base: string;
}

async function createLoaderHarness(): Promise<LoaderHarness> {
  const base = await tempDir("harness-dotdot-loader-");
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

async function writePackage(
  directory: string,
  id: string,
  bundles: string[],
  files: Record<string, string>
): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name: id,
        version: "1.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id,
            capabilities: ["tools"],
            bundles,
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  for (const [relativePath, content] of Object.entries(files)) {
    const path = join(directory, relativePath);
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, content, "utf8");
  }
}

describe("plugin loader containment of dot-dot folder names", () => {
  it("accepts an entry, a relative import and a package export in a ..a folder", async () => {
    const harness = await createLoaderHarness();
    try {
      const id = "dotdot-a-plugin";
      const directory = join(harness.sourceRoot, id);
      const entry = join(directory, "..a", "bundle.mjs");
      await writePackage(directory, id, [entry], {
        "..a/bundle.mjs":
          `import { label } from './helper.mjs';\nimport { depLabel } from 'dotdot-a-dep';\nexport const bundles = [{ name: label + depLabel, register() {} }];\n`,
        "..a/helper.mjs": `export const label = "dotdot-a-bundle";\n`,
        "node_modules/dotdot-a-dep/package.json": JSON.stringify({
          name: "dotdot-a-dep",
          version: "1.0.0",
          type: "module",
          exports: { ".": { import: "./..a/exported.mjs" } },
        }),
        "node_modules/dotdot-a-dep/..a/exported.mjs": `export const depLabel = "-dep";\n`,
      });

      await harness.loader.status();
      const enabled = await harness.loader.enable(id);
      expect(enabled.enabled).toBe(true);
      expect(enabled.error).toBeUndefined();

      const snapshots = (
        harness.loader as unknown as {
          moduleSnapshots: Map<string, { packageRoot: string }>;
        }
      ).moduleSnapshots;
      const snapshot = snapshots.get(id);
      expect(snapshot).toBeDefined();
      const snapshotBundle = await readFile(
        join(snapshot!.packageRoot, "..a", "bundle.mjs"),
        "utf8"
      );
      expect(snapshotBundle).toContain("from './helper.mjs'");
      expect(snapshotBundle).not.toMatch(/from ['"]file:\/\/[^'"]*helper\.mjs['"]/);
      expect(snapshotBundle).not.toContain("'dotdot-a-dep'");
      expect(snapshotBundle).toContain("/..a/exported.mjs");
    } finally {
      await removeDir(harness.base);
    }
  });

  it.each([
    ["dotdot-dot", [".."]],
    ["dotdot-parent", ["../escape.mjs"]],
  ])("refuses the traversal entry %s %j", async (id, bundles) => {
    const harness = await createLoaderHarness();
    try {
      const directory = join(harness.sourceRoot, id);
      await writePackage(directory, id, bundles, {
        "bundle.mjs": `export const bundles = [{ name: "unused", register() {} }];\n`,
      });
      await harness.loader.status();
      await expect(harness.loader.enable(id)).rejects.toThrow();
    } finally {
      await removeDir(harness.base);
    }
  });

  it("refuses an absolute entry that leaves the package and a link that leaves the package", async () => {
    const harness = await createLoaderHarness();
    try {
      const outside = join(harness.base, "outside.mjs");
      await writeFile(
        outside,
        `export const bundles = [{ name: "outside-bundle", register() {} }];\n`,
        "utf8"
      );

      const absoluteId = "dotdot-absolute";
      await writePackage(
        join(harness.sourceRoot, absoluteId),
        absoluteId,
        [join(harness.sourceRoot, "..", "outside.mjs")],
        { "bundle.mjs": `export const bundles = [{ name: "unused", register() {} }];\n` }
      );

      const linkId = "dotdot-link";
      const linkDir = join(harness.sourceRoot, linkId);
      await writePackage(linkDir, linkId, [join(linkDir, "..a", "link.mjs")], {
        "bundle.mjs": `export const bundles = [{ name: "unused", register() {} }];\n`,
      });
      await mkdir(join(linkDir, "..a"), { recursive: true });
      await symlink(outside, join(linkDir, "..a", "link.mjs"), "file");

      await harness.loader.status();
      await expect(harness.loader.enable(absoluteId)).rejects.toThrow();
      await expect(harness.loader.enable(linkId)).rejects.toThrow();
    } finally {
      await removeDir(harness.base);
    }
  });
});
