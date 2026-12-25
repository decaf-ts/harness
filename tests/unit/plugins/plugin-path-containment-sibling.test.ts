import "reflect-metadata";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PluginWatcherService } from "../../../src/backend/plugins/PluginWatcherService";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { removeDir, tempDir } from "../core/tools/support";

describe("path containment of a sibling folder with a backslash in its name", () => {
  it("answers undefined for a watcher path under a sibling of the watched root", async () => {
    const base = await tempDir("harness-watcher-sibling-");
    try {
      const root = join(base, "plugins");
      const sibling = join(base, "plugins\\evil");
      const packageDir = join(sibling, "pkg");
      await mkdir(join(packageDir, "sub"), { recursive: true });
      await writeFile(
        join(packageDir, "package.json"),
        JSON.stringify({ name: "evil", decaf: { plugin: { apiVersion: 2, id: "evil" } } })
      );
      const watcher = new PluginWatcherService();
      const internal = watcher as unknown as {
        resolveOwner(root: string, target: string): Promise<string | undefined>;
      };
      const owner = await internal.resolveOwner(root, join(packageDir, "sub", "file.ts"));
      expect(owner).toBeUndefined();
    } finally {
      await removeDir(base);
    }
  });

  it("keeps the loader's plugin ownership and managed state off a sibling folder", async () => {
    const base = await tempDir("harness-loader-sibling-");
    try {
      const installRoot = join(base, "plugins");
      const pluginDir = join(installRoot, "pkg");
      const siblingOfRoot = join(base, "plugins\\evil", "pkg");
      const siblingOfPlugin = join(installRoot, "pkg\\evil");
      await mkdir(pluginDir, { recursive: true });
      await mkdir(siblingOfRoot, { recursive: true });
      await mkdir(siblingOfPlugin, { recursive: true });
      await writeFile(join(siblingOfPlugin, "file.ts"), "export {};\n");
      const loader = new PluginLoaderService();
      const internal = loader as unknown as {
        installed: Map<string, { plugin: { name: string; directory: string } }>;
        isManagedDirectory(directory: string): boolean;
      };
      internal.installed.set("pkg", {
        plugin: { name: "pkg", directory: pluginDir } as never,
      });
      expect(internal.isManagedDirectory(siblingOfRoot)).toBe(false);
      expect(loader.pluginForPath(join(siblingOfPlugin, "file.ts"))).toBeUndefined();
    } finally {
      await removeDir(base);
    }
  });
});
