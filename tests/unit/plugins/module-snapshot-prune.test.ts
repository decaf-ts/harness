import "reflect-metadata";
import { spawnSync } from "node:child_process";
import { mkdir, readdir, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { removeDir, tempDir } from "../core/tools/support";
import { describe, it, expect } from "vitest";

/** Creates a cache folder, optionally used by `pids` and last touched hours ago. */
async function folder(
  root: string,
  name: string,
  options: { pids?: number[]; old?: boolean } = {}
): Promise<void> {
  const path = join(root, name);
  await mkdir(join(path, ".users"), { recursive: true });
  for (const pid of options.pids ?? [])
    await writeFile(join(path, ".users", String(pid)), "");
  if (!options.old) return;
  const then = new Date(Date.now() - 24 * 60 * 60 * 1000);
  for (const pid of options.pids ?? [])
    await utimes(join(path, ".users", String(pid)), then, then);
  await utimes(path, then, then);
}

describe("module snapshot prune with a shared cache", () => {
  it("removes only the folders no other live process can be using", async () => {
    const cache = await tempDir("harness-snapshot-prune-");
    const live = process.ppid;
    const dead = spawnSync(process.execPath, ["-e", ""]).pid as number;
    try {
      await folder(cache, "active");
      // kept
      await folder(cache, `.staging-${live}-aaa`, { old: true });
      await folder(cache, `.staging-${dead}-young`);
      await folder(cache, ".staging-unnamed-young");
      await folder(cache, "used-by-live", { pids: [live], old: true });
      await folder(cache, "used-by-dead-young", { pids: [dead] });
      // removed
      await folder(cache, `.staging-${process.pid}-bbb`);
      await folder(cache, `.staging-${dead}-old`, { old: true });
      await folder(cache, ".staging-unnamed-old", { old: true });
      await folder(cache, "own-older", { pids: [process.pid] });
      await folder(cache, "used-by-dead-old", { pids: [dead], old: true });

      const loader = new PluginLoaderService() as unknown as {
        pruneModuleSnapshots(
          name: string,
          activeRoot: string,
          previousRoot: string | undefined,
          log: object
        ): Promise<void>;
      };
      await loader.pruneModuleSnapshots(
        "plugin",
        join(cache, "active"),
        undefined,
        {}
      );

      expect((await readdir(cache)).sort()).toEqual(
        [
          "active",
          `.staging-${live}-aaa`,
          `.staging-${dead}-young`,
          ".staging-unnamed-young",
          "used-by-live",
          "used-by-dead-young",
        ].sort()
      );
    } finally {
      await removeDir(cache);
    }
  });
});
