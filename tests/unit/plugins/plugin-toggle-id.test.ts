import "reflect-metadata";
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
    effect: () => undefined,
  }) as unknown as BundleContext;

async function failureOf(action: () => Promise<unknown>): Promise<{ code?: number; message?: string } | undefined> {
  try {
    await action();
  } catch (error) {
    return error as { code?: number; message?: string };
  }
  return undefined;
}

describe("PluginLoaderService resolve plugin id or package name", () => {
  let base: string;
  let installRoot: string;

  beforeEach(async () => {
    base = await tempDir("harness-plugin-id-unit-");
    installRoot = join(base, "plugins");
    await mkdir(installRoot, { recursive: true });
  });

  afterEach(async () => {
    await removeDir(base);
  });

  it("enables and disables by id and by name with the same result and saved state", async () => {
    const persisted: Array<[string, boolean]> = [];
    await writePlugin(join(installRoot, "id-toggle"), "fixture-id-toggle", "fixture-id");
    const loader = new PluginLoaderService();
    loader.initialize(
      {
        roots: [installRoot],
        installRoot,
        enabled: [],
        persistEnabled: async (name, enabled) => {
          persisted.push([name, enabled]);
        },
      },
      factory
    );

    const byIdOn = await loader.setEnabled("fixture-id", true);
    expect(byIdOn.name).toBe("fixture-id-toggle");
    expect(byIdOn.enabled).toBe(true);
    expect(loader.isAllowlisted("fixture-id-toggle")).toBe(true);
    expect(loader.configSnapshot().enabled).toContain("fixture-id-toggle");
    expect(loader.configSnapshot().enabled).not.toContain("fixture-id");
    const byIdOff = await loader.setEnabled("fixture-id", false);
    expect(byIdOff.enabled).toBe(false);
    expect(loader.isAllowlisted("fixture-id-toggle")).toBe(false);
    expect(loader.configSnapshot().disabled).toContain("fixture-id-toggle");
    expect(loader.configSnapshot().disabled).not.toContain("fixture-id");

    const byNameOn = await loader.setEnabled("fixture-id-toggle", true);
    expect(byNameOn.enabled).toBe(true);
    const byNameOff = await loader.setEnabled("fixture-id-toggle", false);
    expect(byNameOff.enabled).toBe(false);

    expect(persisted).toEqual([
      ["fixture-id-toggle", true],
      ["fixture-id-toggle", false],
      ["fixture-id-toggle", true],
      ["fixture-id-toggle", false],
    ]);
  });

  it("answers 404 for an unknown name or id", async () => {
    const loader = new PluginLoaderService();
    loader.initialize({ roots: [installRoot], installRoot, enabled: [] }, factory);

    const unknownName = await failureOf(() => loader.setEnabled("not-installed", true));
    const unknownId = await failureOf(() => loader.setEnabled("no-such-id", false));
    expect(unknownName?.code).toBe(404);
    expect(unknownId?.code).toBe(404);
  });

  it("refuses a locked plugin by its manifest id and by its package name", async () => {
    await writePlugin(join(installRoot, "locked-package"), "locked-package", "locked-id");
    const loader = new PluginLoaderService();
    loader.initialize(
      { roots: [installRoot], installRoot, enabled: ["locked-package"], locked: ["locked-package"] },
      factory
    );

    const byId = await failureOf(() => loader.setEnabled("locked-id", false));
    const byName = await failureOf(() => loader.setEnabled("locked-package", false));
    expect(byId?.code).toBe(409);
    expect(byName?.code).toBe(409);
    expect(loader.isAllowlisted("locked-package")).toBe(true);
  });

  it("refuses an id shared by two packages instead of turning one on, and package names still work", async () => {
    await writePlugin(join(installRoot, "shared-a"), "shared-a", "shared-id");
    await writePlugin(join(installRoot, "shared-b"), "shared-b", "shared-id");
    const loader = new PluginLoaderService();
    loader.initialize({ roots: [installRoot], installRoot, enabled: [] }, factory);

    const byId = await failureOf(() => loader.setEnabled("shared-id", true));
    expect(byId?.code).toBe(409);
    expect(byId?.message).toContain("shared-a");
    expect(byId?.message).toContain("shared-b");
    expect(loader.configSnapshot().enabled).toEqual([]);
    const statuses = await loader.status();
    expect(statuses.filter((entry) => entry.enabled)).toEqual([]);

    const enabledA = await loader.setEnabled("shared-a", true);
    expect(enabledA.name).toBe("shared-a");
    expect(enabledA.enabled).toBe(true);
    const after = await loader.status();
    expect(after.find((entry) => entry.name === "shared-a")?.enabled).toBe(true);
    expect(after.find((entry) => entry.name === "shared-b")?.enabled).toBe(false);
  });

  it("refuses a key that is both a package name and another package's manifest id", async () => {
    await writePlugin(join(installRoot, "chat"), "chat", "third-party-chat");
    await writePlugin(join(installRoot, "another-chat"), "another-chat", "chat");
    const loader = new PluginLoaderService();
    loader.initialize({ roots: [installRoot], installRoot, enabled: [] }, factory);

    const ambiguous = await failureOf(() => loader.setEnabled("chat", true));
    expect(ambiguous?.code).toBe(409);
    expect(ambiguous?.message).toContain("another-chat");
    expect(ambiguous?.message).toContain("chat");
    expect(loader.configSnapshot().enabled).toEqual([]);

    const byName = await loader.setEnabled("another-chat", true);
    expect(byName.name).toBe("another-chat");
    expect(byName.enabled).toBe(true);
  });
});
