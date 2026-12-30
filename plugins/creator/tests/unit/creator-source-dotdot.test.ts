import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CreatorPipelineError,
  confineSource,
} from "../../src/backend/index.js";

const originalCwd = process.cwd();

function settingsOf(sandboxRoot: string, sourceRoots: string) {
  return {
    sandboxRoot,
    sourceRoots,
    maxFiles: 10,
    maxFileBytes: 1000,
    maxSnapshotBytes: 10_000,
  };
}

async function dir(path: string): Promise<string> {
  await fs.mkdir(path, { recursive: true });
  return path;
}

describe("creator confineSource roots and dot-dot names", () => {
  let base: string | undefined;

  afterEach(async () => {
    process.chdir(originalCwd);
    if (base) await fs.rm(base, { recursive: true, force: true });
    base = undefined;
  });

  async function layout(): Promise<{ base: string; cwd: string; sandbox: string; configured: string }> {
    base = await fs.realpath(await fs.mkdtemp(join(tmpdir(), "creator-dotdot-")));
    const work = await dir(join(base, "..work"));
    const cwd = await dir(join(work, "start"));
    const sandbox = await dir(join(work, "sandbox"));
    const configured = await dir(join(work, "configured"));
    await dir(join(configured, "..a"));
    process.chdir(cwd);
    return { base, cwd, sandbox, configured };
  }

  it("refuses the parent of each root, accepts the root and a folder below", async () => {
    const { base: rootBase, cwd, sandbox, configured } = await layout();
    const settings = settingsOf(sandbox, configured);
    const work = join(rootBase, "..work");

    await expect(confineSource(settings, work)).rejects.toBeInstanceOf(CreatorPipelineError);
    await expect(confineSource(settings, cwd)).resolves.toBe(cwd);
    await expect(confineSource(settings, sandbox)).resolves.toBe(sandbox);
    await expect(confineSource(settings, configured)).resolves.toBe(configured);
    await expect(confineSource(settings, join(configured, "..a"))).resolves.toBe(join(configured, "..a"));
  });

  it("refuses the folder above the plugin a dot-dot parent root would let through", async () => {
    const { configured } = await layout();
    const settings = settingsOf(configured, "");
    await expect(confineSource(settings, configured)).resolves.toBe(configured);
    // The sandbox root's direct parent contains it but is not inside it.
    await expect(confineSource(settings, join(configured, ".."))).rejects.toBeInstanceOf(CreatorPipelineError);
  });

  it.each([["src"], [join("src", "a", "b")]])(
    "accepts the plugin root when started in the plugin under %s",
    async (sub) => {
      const { base: rootBase } = await layout();
      const plugin = await dir(join(rootBase, "..plugin"));
      await fs.writeFile(
        join(plugin, "package.json"),
        JSON.stringify({ name: "dotdot-plugin", decaf: { plugin: { apiVersion: 2, id: "dotdot-plugin" } } })
      );
      const startedIn = await dir(join(plugin, sub));
      process.chdir(startedIn);
      const settings = settingsOf(join(rootBase, "sandbox"), "");
      await expect(confineSource(settings, plugin)).resolves.toBe(plugin);
      await expect(confineSource(settings, join(plugin, "src"))).resolves.toBe(join(plugin, "src"));
      await expect(confineSource(settings, rootBase)).rejects.toBeInstanceOf(CreatorPipelineError);
    }
  );

  it("adds nothing when the nearest package.json is not a plugin", async () => {
    const { base: rootBase } = await layout();
    const plain = await dir(join(rootBase, "plain"));
    await fs.writeFile(join(plain, "package.json"), JSON.stringify({ name: "plain-package" }));
    const startedIn = await dir(join(plain, "src"));
    process.chdir(startedIn);
    const settings = settingsOf(join(rootBase, "sandbox"), "");
    await expect(confineSource(settings, plain)).rejects.toBeInstanceOf(CreatorPipelineError);
  });

  it("adds nothing when the nearest package.json cannot be read as a manifest", async () => {
    const { base: rootBase } = await layout();
    const broken = await dir(join(rootBase, "broken"));
    await fs.writeFile(join(broken, "package.json"), "{ not json");
    const startedIn = await dir(join(broken, "src"));
    process.chdir(startedIn);
    const settings = settingsOf(join(rootBase, "sandbox"), "");
    await expect(confineSource(settings, broken)).rejects.toBeInstanceOf(CreatorPipelineError);
  });
});
