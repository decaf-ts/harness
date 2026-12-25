import "reflect-metadata";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import {
  bootHarness,
  PLUGIN_FIXTURES_ROOT,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { afterAll, describe, expect, it, vi } from "vitest";

const base = mkdtempSync(join(tmpdir(), "harness-always-routes-"));
const workspaceRoot = join(base, "workspace");
const harnessHome = join(base, "home");
const dataRoot = join(base, "data");
const pluginName = "harness-always-routes-fixture";
const settingsPath = "/always-routes-fixture/settings";
const regularPath = "/always-routes-fixture/regular";

const ENV_KEYS = [
  "HARNESS__LLM__PROVIDER",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__HOME",
] as const;
const previousEnv = new Map<string, string | undefined>(
  ENV_KEYS.map((key) => [key, process.env[key]])
);
const MANAGED_PLUGIN_ENV = Object.keys(process.env).filter((key) =>
  /^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)
);
const previousPluginEnv = new Map(
  MANAGED_PLUGIN_ENV.map((key) => [key, process.env[key]])
);

for (const key of MANAGED_PLUGIN_ENV) delete process.env[key];
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const directory of [workspaceRoot, harnessHome, dataRoot]) {
  mkdirSync(directory, { recursive: true });
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

const boot = (alias: string) =>
  bootHarness({
    persistence: { adapter: "fs", root: dataRoot, alias } as never,
    port: 0,
    host: "127.0.0.1",
    profile: "base",
    patchPath: false,
    pluginLoadingMode: "npm",
    pluginRoots: [PLUGIN_FIXTURES_ROOT],
    enabledPlugins: [pluginName],
  });

const statusOf = async (baseUrl: string, path: string): Promise<number> =>
  (await request(`${baseUrl}${path}`)).status;

/**
 * Resets the process state for a second live server. `resetHarnessProcessState`
 * clears string-keyed injectables, while decaf services live under symbol keys,
 * so clear those instances too without closing the first server.
 */
function resetLiveServices(): void {
  resetHarnessProcessState();
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<PropertyKey, { instance?: unknown }>;
  };
  for (const key of Reflect.ownKeys(registry.cache)) {
    registry.cache[key].instance = undefined;
  }
}

describe("harness integration: always routes survive close and reboot in one process", () => {
  it("mounts the always settings route on three boots while a disable keeps it on the running server", async () => {
    const first = await boot(`always-routes-a-${randomUUID()}`);
    const firstUrl = serverUrl(first);
    try {
      expect(await statusOf(firstUrl, settingsPath)).toBe(200);
      expect(await statusOf(firstUrl, regularPath)).toBe(200);

      await first.loader.disable(pluginName);
      expect(await statusOf(firstUrl, settingsPath)).toBe(200);
      expect(await statusOf(firstUrl, regularPath)).toBe(404);
    } finally {
      await first.close();
    }

    const second = await boot(`always-routes-b-${randomUUID()}`);
    const secondUrl = serverUrl(second);
    try {
      expect(await statusOf(secondUrl, settingsPath)).toBe(200);
      expect(await statusOf(secondUrl, regularPath)).toBe(200);
    } finally {
      await second.close();
    }

    const third = await boot(`always-routes-c-${randomUUID()}`);
    const thirdUrl = serverUrl(third);
    try {
      expect(await statusOf(thirdUrl, settingsPath)).toBe(200);
      expect(await statusOf(thirdUrl, regularPath)).toBe(200);
    } finally {
      await third.close();
    }
  });

  it("keeps the always route of a live second server when the first one closes", async () => {
    resetLiveServices();
    const first = await boot(`always-routes-live-a-${randomUUID()}`);
    const firstUrl = serverUrl(first);
    let second: Awaited<ReturnType<typeof boot>> | undefined;
    try {
      expect(await statusOf(firstUrl, settingsPath)).toBe(200);
      resetLiveServices();
      second = await boot(`always-routes-live-b-${randomUUID()}`);
      const secondUrl = serverUrl(second);
      expect(await statusOf(firstUrl, settingsPath)).toBe(200);
      expect(await statusOf(secondUrl, settingsPath)).toBe(200);

      await first.close();
      expect(
        first.pluginHttp.describeRoutes().some((route) => route.path === settingsPath)
      ).toBe(false);
      expect(await statusOf(secondUrl, settingsPath)).toBe(200);
    } finally {
      await second?.close();
    }
  });
});

afterAll(async () => {
  await removeDir(base);
  for (const key of MANAGED_PLUGIN_ENV) delete process.env[key];
  for (const [key, value] of previousPluginEnv) {
    if (value !== undefined) process.env[key] = value;
  }
  for (const key of ENV_KEYS) {
    const value = previousEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
