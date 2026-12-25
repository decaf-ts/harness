import "reflect-metadata";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BundleContext } from "../../../src/backend/plugins/types";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import { removeDir, tempDir } from "../core/tools/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

async function writePlugin(directory: string, name: string, id: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: "1.0.0",
        private: true,
        type: "module",
        decaf: { plugin: { id, bundles: ["./bundle.mjs"] } },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, "bundle.mjs"),
    `export const bundles = [{ name: "${name}-bundle", register() {} }];\n`,
    "utf8"
  );
}

const factory = (plugin: { name: string }): BundleContext =>
  ({
    plugin,
    tools: { register: () => () => undefined },
    prompts: {
      section: () => () => undefined,
      addContext: () => () => undefined,
      variable: () => () => undefined,
    },
    skills: { registerProvider: () => () => undefined },
    effect: () => () => undefined,
  }) as unknown as BundleContext;

describe("PluginLoaderService resolves a manifest id only at the public entry points", () => {
  let base: string;
  let installRoot: string;

  beforeEach(async () => {
    base = await tempDir("harness-plugin-id-entry-");
    installRoot = join(base, "plugins");
    await mkdir(installRoot, { recursive: true });
  });

  afterEach(async () => {
    await removeDir(base);
  });

  it.each([
    { label: "locked", otherName: "locked-chat", locked: ["locked-chat"] },
    { label: "unlocked", otherName: "other-chat", locked: [] },
  ])(
    "refuses a $label package whose id names a concurrently removed package",
    async ({ otherName, locked }) => {
      await writePlugin(join(installRoot, "chat"), "chat", "third-party-chat");
      await writePlugin(join(installRoot, otherName), otherName, "chat");
      const loader = new PluginLoaderService();
      loader.initialize(
        { roots: [installRoot], installRoot, enabled: [], locked },
        factory
      );
      await loader.status();

      const results = await Promise.allSettled([
        loader.remove("chat"),
        loader.remove("chat"),
      ]);
      const codes = results.map((result) =>
        result.status === "rejected"
          ? (result.reason as { code?: number }).code
          : undefined
      );
      expect(codes).toEqual([409, 409]);
      expect(existsSync(join(installRoot, "chat", "package.json"))).toBe(true);
      expect(existsSync(join(installRoot, otherName, "package.json"))).toBe(true);
      expect((await loader.status()).some((entry) => entry.name === otherName)).toBe(true);
    }
  );

  it("does not activate a package whose manifest id matches a stale overlay enable name", async () => {
    await writePlugin(join(installRoot, "legit-package"), "legit-package", "gone-plugin");
    const loader = new PluginLoaderService();
    loader.initialize({ roots: [installRoot], installRoot, enabled: [] }, factory);
    await loader.activateAll();

    await loader.applyPatchOverlay({ enable: ["gone-plugin"] });
    const statuses = await loader.status();
    expect(statuses.find((entry) => entry.name === "legit-package")?.enabled).toBe(false);
  });

  it("reports a shared manifest id as not resolvable instead of throwing", async () => {
    await writePlugin(join(installRoot, "shared-a"), "shared-a", "shared-id");
    await writePlugin(join(installRoot, "shared-b"), "shared-b", "shared-id");
    const loader = new PluginLoaderService();
    loader.initialize({ roots: [installRoot], installRoot, enabled: [] }, factory);
    await loader.status();

    expect(() => loader.hasPlugin("shared-id")).not.toThrow();
    expect(loader.hasPlugin("shared-id")).toBe(false);
    expect(loader.hasPlugin("shared-a")).toBe(true);
  });
});
