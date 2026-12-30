import "reflect-metadata";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import type { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type { PluginStatus } from "../../../src/backend/plugins/types";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { resetHarnessProcessState } from "./server-support";

const base = mkdtempSync(join(tmpdir(), "harness-wp8-uninstall-int-"));
const sourceRoot = join(base, "source");
const emptyRoot = join(base, "npm");
const workspaceRoot = join(base, "workspace");
const harnessHome = join(base, "home");
const patchPath = join(base, "harness.patch.json");
const name = "wp8-integration-source-plugin";
const sourceDirectory = join(sourceRoot, name);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

const MANAGED_PLUGIN_ENV = Object.keys(process.env).filter((key) =>
  /^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)
);
const previousPluginEnv = new Map(
  MANAGED_PLUGIN_ENV.map((key) => [key, process.env[key]])
);
for (const key of MANAGED_PLUGIN_ENV) delete process.env[key];

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

function writeFixture(): void {
  mkdirSync(sourceDirectory, { recursive: true });
  writeFileSync(
    join(sourceDirectory, "package.json"),
    JSON.stringify(
      {
        name,
        version: "1.0.0",
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: name,
            capabilities: [],
            entry: "./entry.mjs",
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  writeFileSync(
    join(sourceDirectory, "entry.mjs"),
    'export const bundles = [{ name: "wp8-source-uninstall", register() {} }];\n',
    "utf8"
  );
}

async function coldBoot(
  alias: string,
  enabledPlugins: string[]
): Promise<HarnessServer> {
  resetHarnessProcessState();
  vi.resetModules();
  const { bootstrapHarnessServer } = await import(
    "../../../src/backend/server/bootstrap"
  );
  const server = await bootstrapHarnessServer({
    persistence: { adapter: "ram", alias },
    port: 0,
    host: "127.0.0.1",
    patchPath,
    pluginRoots: [emptyRoot],
    pluginSourceRoots: [sourceRoot],
    pluginLoadingMode: "source",
    pluginDirs: [],
    enabledPlugins,
  });
  return server.listen();
}

async function currentLoader(): Promise<PluginLoaderService> {
  const { Service } = await import("@decaf-ts/core");
  return Service.get<PluginLoaderService>("harness-plugins");
}

describe("harness integration: source plugin uninstall persists in the patch overlay (WP8.5)", () => {
  beforeAll(() => {
    mkdirSync(sourceRoot, { recursive: true });
    mkdirSync(emptyRoot, { recursive: true });
    mkdirSync(workspaceRoot, { recursive: true });
    mkdirSync(harnessHome, { recursive: true });
    writeFixture();
  });

  afterAll(async () => {
    await removeDir(base);
    for (const key of MANAGED_PLUGIN_ENV) delete process.env[key];
    for (const [key, value] of previousPluginEnv) {
      if (value !== undefined) process.env[key] = value;
    }
  });

  void test("logical uninstall removes the plugin from status, keeps files, and survives a cold reboot", async () => {
    let server = await coldBoot("saa-4807-wp8-uninstall-a", [name]);
    try {
      const loader = await currentLoader();
      const initial = await loader.status();
      const active = initial.find((entry: PluginStatus) => entry.name === name);
      expect(active?.enabled).toBe(true);
      expect(active?.managed).toBe(false);
      expect(active?.loadingMode).toBe("source");

      const removed = await loader.remove(name);
      expect(removed.uninstalled).toBe(true);
      expect(removed.enabled).toBe(false);
      expect(existsSync(join(sourceDirectory, "package.json"))).toBe(true);
      expect(existsSync(join(sourceDirectory, "entry.mjs"))).toBe(true);
      const patch = JSON.parse(readFileSync(patchPath, "utf8"));
      expect(patch.plugins?.uninstalled ?? []).toContain(name);
      expect(patch.plugins?.enable ?? []).not.toContain(name);
    } finally {
      await server.close();
    }

    server = await coldBoot("saa-4807-wp8-uninstall-b", []);
    try {
      const loader = await currentLoader();
      const statuses = await loader.status();
      expect(statuses.some((entry: PluginStatus) => entry.name === name)).toBe(
        false
      );
      expect(loader.configSnapshot().uninstalled).toContain(name);

      const reinstalled = await loader.install(sourceDirectory, {
        inPlace: true,
      });
      expect(reinstalled.name).toBe(name);
      expect(reinstalled.enabled).toBe(false);
      expect(reinstalled.managed).toBe(false);
      const patch = JSON.parse(readFileSync(patchPath, "utf8"));
      expect(patch.plugins?.uninstalled ?? []).not.toContain(name);
      const enabled = await loader.enable(name);
      expect(enabled.enabled).toBe(true);
    } finally {
      await server.close();
    }
  });
});
