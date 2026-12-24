import "reflect-metadata";
import { access, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  PluginLoadError,
  PluginManagementError,
} from "../../../src/shared/errors";
import {
  checkManifestCompatibility,
  PluginLoaderService,
} from "../../../src/backend/plugins/PluginLoaderService";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";
import { removeDir, tempDir } from "../core/tools/support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const HARNESS_VERSION = "0.4.0";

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

function freshLoader(): PluginLoaderService {
  const loader = new PluginLoaderService();
  (loader as any).config = {};
  (loader as any).installed?.clear();
  (loader as any).installSources?.clear();
  (loader as any).uninstalledNames?.clear();
  return loader;
}

async function writeFixture(
  directory: string,
  name: string,
  plugin: Record<string, any> | null,
  options: { version?: string; engines?: Record<string, string> } = {}
): Promise<string> {
  await mkdir(directory, { recursive: true });
  const pkg: Record<string, any> = {
    name,
    version: options.version ?? "1.0.0",
    private: true,
    type: "module",
  };
  if (plugin !== null) {
    pkg.decaf = { plugin };
  }
  if (options.engines) pkg.engines = options.engines;
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(pkg, null, 2),
    "utf8"
  );
  await writeFile(
    join(directory, "bundle.mjs"),
    'export const bundles = [{ name: "noop-bundle", register() {} }];\n',
    "utf8"
  );
  return directory;
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function stagingDirectories(root: string): Promise<string[]> {
  const entries = await readdir(root).catch(() => [] as string[]);
  return entries.filter((entry) => entry.startsWith(".staging-"));
}

describe("plugin manifest compatibility gate (WP8.1)", () => {
  let base: string;
  let installRoot: string;

  beforeEach(async () => {
    base = await tempDir("harness-wp8-compat-");
    installRoot = join(base, "plugins");
    await mkdir(installRoot, { recursive: true });
  });

  afterEach(async () => {
    await removeDir(base);
  });

  it("accepts compatible ranges and rejects incompatible, malformed, and wrong apiVersion manifests", () => {
    expect(
      checkManifestCompatibility(
        {
          engines: { harness: ">=0.4.0 <1.0.0" },
        },
        HARNESS_VERSION
      )
    ).toEqual({
      ok: true,
      harnessVersion: HARNESS_VERSION,
      required: ">=0.4.0 <1.0.0",
    });
    expect(
      checkManifestCompatibility(
        {
          decaf: {
            plugin: {
              apiVersion: 2,
              compatibility: { harness: "^0.4.0" },
            },
          },
        },
        HARNESS_VERSION
      )
    ).toMatchObject({
      ok: true,
      harnessVersion: HARNESS_VERSION,
      required: "^0.4.0",
    });
    expect(
      checkManifestCompatibility(
        { decaf: { plugin: { apiVersion: 1 } } },
        HARNESS_VERSION
      ).ok
    ).toBe(true);
    expect(
      checkManifestCompatibility(
        { decaf: { plugin: { apiVersion: 2 } } },
        HARNESS_VERSION
      ).ok
    ).toBe(true);

    const incompatible = checkManifestCompatibility(
      { engines: { harness: "^9.0.0" } },
      HARNESS_VERSION
    );
    expect(incompatible.ok).toBe(false);
    expect(incompatible.required).toBe("^9.0.0");
    expect(incompatible.reason).toContain("does not satisfy");

    const malformed = checkManifestCompatibility(
      { engines: { harness: "not-a-range" } },
      HARNESS_VERSION
    );
    expect(malformed.ok).toBe(false);
    expect(malformed.reason).toContain("invalid harness compatibility range");

    const wrongApi = checkManifestCompatibility(
      { decaf: { plugin: { apiVersion: 3 } } },
      HARNESS_VERSION
    );
    expect(wrongApi.ok).toBe(false);
    expect(wrongApi.reason).toContain("unsupported plugin apiVersion 3");
  });

  it("rejects incompatible, malformed, wrong-apiVersion, unknown-capability, and missing-entry packages before placement", async () => {
    const cases: Array<{
      name: string;
      plugin: Record<string, any>;
      engines?: Record<string, string>;
      message: RegExp;
    }> = [
      {
        name: "compat-incompatible",
        plugin: { bundles: ["./bundle.mjs"] },
        engines: { harness: "^9.0.0" },
        message: /does not satisfy/,
      },
      {
        name: "compat-malformed",
        plugin: { bundles: ["./bundle.mjs"] },
        engines: { harness: "not-a-range" },
        message: /invalid harness compatibility range/,
      },
      {
        name: "compat-api-version",
        plugin: { apiVersion: 3, bundles: ["./bundle.mjs"] },
        message: /unsupported plugin apiVersion 3/,
      },
      {
        name: "compat-capability",
        plugin: {
          apiVersion: 2,
          id: "compat-capability",
          capabilities: ["tools", "bogus"],
          bundles: ["./bundle.mjs"],
        },
        message: /unknown v2 capability.*bogus/,
      },
      {
        name: "compat-missing-entry",
        plugin: { apiVersion: 2, id: "compat-missing-entry", capabilities: [] },
        message: /missing a v2 entry module/,
      },
      {
        name: "compat-missing-entry-file",
        plugin: {
          apiVersion: 2,
          id: "compat-missing-entry-file",
          capabilities: [],
          entry: "./absent.mjs",
        },
        message: /cannot be resolved/,
      },
      {
        name: "compat-missing-bundle-file",
        plugin: { bundles: ["./missing-bundle.mjs"] },
        message: /cannot be resolved/,
      },
    ];
    for (const testCase of cases) {
      const loader = freshLoader();
      loader.initialize(
        {
          roots: [installRoot],
          installRoot,
          loadingMode: "npm",
          enabled: [],
          harnessVersion: HARNESS_VERSION,
        },
        factory
      );
      const source = await writeFixture(
        join(base, "sources", testCase.name),
        testCase.name,
        testCase.plugin,
        { engines: testCase.engines }
      );
      const target = join(installRoot, testCase.name);
      const error = await loader.install(source).then(
        () => undefined,
        (caught: unknown) => caught
      );
      expect(error).toBeInstanceOf(PluginLoadError);
      expect((error as Error).message).toMatch(testCase.message);
      expect(await pathExists(target)).toBe(false);
      expect(await stagingDirectories(installRoot)).toEqual([]);
    }
  });

  it("records compatibility/error on discovery and refuses activation of an incompatible plugin", async () => {
    const name = "compat-discovered";
    const directory = join(installRoot, name);
    await writeFixture(
      directory,
      name,
      { bundles: ["./bundle.mjs"] },
      { engines: { harness: "^9.0.0" } }
    );
    const loader = freshLoader();
    loader.initialize(
      {
        roots: [installRoot],
        installRoot,
        loadingMode: "npm",
        enabled: [],
        harnessVersion: HARNESS_VERSION,
      },
      factory
    );

    const statuses = await loader.status();
    const discovered = statuses.find((entry) => entry.name === name);
    expect(discovered).toBeDefined();
    expect(discovered?.enabled).toBe(false);
    expect(discovered?.compatibility).toMatchObject({
      ok: false,
      harnessVersion: HARNESS_VERSION,
      required: "^9.0.0",
    });
    expect(discovered?.harnessVersion).toBe(HARNESS_VERSION);
    expect(discovered?.required).toBe("^9.0.0");
    expect(discovered?.managed).toBe(true);
    expect(discovered?.error).toContain("PluginLoadError");
    expect(discovered?.error).toContain("does not satisfy");

    const activation = await loader.activate(name).then(
      () => undefined,
      (caught: unknown) => caught
    );
    expect(activation).toBeInstanceOf(PluginLoadError);
    expect((activation as Error).message).toContain("does not satisfy");
    const after = (await loader.status()).find((entry) => entry.name === name);
    expect(after?.enabled).toBe(false);
    expect(after?.state).toBe("failed");
  });

  it("rejects an incompatible update before placement and preserves the installed version", async () => {
    const name = "compat-update";
    const source = join(base, "sources", name);
    await writeFixture(
      source,
      name,
      { bundles: ["./bundle.mjs"] },
      { version: "1.0.0" }
    );
    const loader = freshLoader();
    loader.initialize(
      {
        roots: [installRoot],
        installRoot,
        loadingMode: "npm",
        enabled: [],
        harnessVersion: HARNESS_VERSION,
      },
      factory
    );
    await loader.install(source);
    await loader.enable(name);

    await writeFixture(
      source,
      name,
      { bundles: ["./bundle.mjs"] },
      { version: "2.0.0", engines: { harness: "^9.0.0" } }
    );
    const error = await loader.update(name).then(
      () => undefined,
      (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(PluginManagementError);
    expect((error as Error).message).toContain("does not satisfy");

    const target = join(installRoot, name);
    const installedManifest = JSON.parse(
      await readFile(join(target, "package.json"), "utf8")
    );
    expect(installedManifest.version).toBe("1.0.0");
    const status = (await loader.status()).find((entry) => entry.name === name);
    expect(status?.version).toBe("1.0.0");
    expect(status?.enabled).toBe(true);
  });
});
