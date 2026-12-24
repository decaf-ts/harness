import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
  waitFor,
  waitForFsWatch,
  waitForWatchedChange,
} from "../../unit/core/tools/support";
import { request, resetHarnessProcessState, serverUrl } from "./server-support";
import { afterAll, afterEach, beforeAll, describe, vi } from "vitest";

const PLUGIN_NAME = "wp9-int-config-plugin";
const ROUTE_PATH = "/wp9-int/config";
const REDACTED = "***redacted***";
const DEFAULT_SECRET = "sk-wp9-int-default-secret-123456";
const RUNTIME_SECRET = "sk-wp9-int-runtime-secret-123456";
const WATCH_SECRET = "sk-wp9-int-watch-secret-123456";
const FAIL_SECRET = "sk-wp9-int-fail-secret-123456";

const SCHEMA = {
  type: "object",
  properties: {
    endpoint: { type: "string" },
    apiKey: { type: "string" },
    retries: { type: "integer", minimum: 0, maximum: 100 },
    mode: { type: "string", enum: ["fast", "slow"] },
    tags: { type: "array", items: { type: "string" }, maxItems: 5 },
  },
  required: ["endpoint"],
  additionalProperties: false,
};

const DEFAULTS = {
  endpoint: "https://default.example.test",
  apiKey: DEFAULT_SECRET,
  retries: 1,
  mode: "fast",
  tags: ["a"],
};

const base = mkdtempSync(join(tmpdir(), "harness-wp9-int-"));
const pluginRoot = join(base, "plugins");
const patchDirectory = join(base, "patch");
const patchPath = join(patchDirectory, "harness.patch.json");
const workspaceRoot = join(base, "workspace");
const harnessHome = join(base, "home");
mkdirSync(workspaceRoot, { recursive: true });
mkdirSync(harnessHome, { recursive: true });
mkdirSync(patchDirectory, { recursive: true });
const stateKey = `wp9_int_state_${Date.now()}`;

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

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

function resetState(): void {
  (globalThis as Record<string, any>)[stateKey] = {
    registers: 0,
    unwinds: 0,
    changes: [],
    currentConfig: null,
  };
}

async function writePlugin(): Promise<void> {
  const directory = join(pluginRoot, PLUGIN_NAME);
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
            capabilities: ["controllers"],
            bundles: ["./bundle.mjs"],
            config: {
              schema: SCHEMA,
              defaults: DEFAULTS,
              volatile: ["apiKey", "retries"],
            },
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  const source = `const stateKey = ${JSON.stringify(stateKey)};
const state = globalThis[stateKey] ?? (globalThis[stateKey] = {
  registers: 0,
  unwinds: 0,
  changes: [],
  currentConfig: null,
});
export const bundles = [{
  name: ${JSON.stringify(`${PLUGIN_NAME}-bundle`)},
  register(ctx) {
    state.registers += 1;
    state.currentConfig = ctx.config;
    if (ctx.config.endpoint === "https://fail.example.test") {
      throw new Error("activation failed with ${FAIL_SECRET}");
    }
    ctx.effect(() => {
      state.unwinds += 1;
    }, { label: "wp9-int-effect" });
    ctx.onConfigChange((config, changedKeys) => {
      state.changes.push({
        config: JSON.parse(JSON.stringify(config)),
        changedKeys: [...changedKeys],
      });
      state.currentConfig = config;
      if (config.retries === 99) {
        throw new Error("volatile handler failed with ${FAIL_SECRET}");
      }
    });
    ctx.effect(ctx.registerRoute({
      method: "get",
      path: ${JSON.stringify(ROUTE_PATH)},
      handler(_req, res) {
        res.statusCode = 200;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({
          config: state.currentConfig,
          registers: state.registers,
          unwinds: state.unwinds,
          changes: state.changes,
        }));
      },
    }));
  },
}];
`;
  await writeFile(join(directory, "bundle.mjs"), source, "utf8");
}

async function coldBoot(
  alias: string,
  options: {
    watch?: boolean;
    patchPath?: string | false;
  } = {}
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
    patchPath: options.patchPath ?? false,
    pluginRoots: [pluginRoot],
    enabledPlugins: [PLUGIN_NAME],
    plugins: { watch: options.watch === true, debounceMs: 40 },
  });
  return server.listen();
}

async function routeState(baseUrl: string): Promise<Record<string, any>> {
  const response = await request<Record<string, any>>(
    `${baseUrl}${ROUTE_PATH}`
  );
  return response.body;
}

function readPatch(): Record<string, any> {
  return JSON.parse(readFileSync(patchPath, "utf8"));
}

function writePatch(body: Record<string, any>): void {
  writeFileSync(patchPath, JSON.stringify(body, null, 2), "utf8");
}

async function currentTool(name: string): Promise<any> {
  const { Service } = await import("@decaf-ts/core");
  const registry = Service.get("harness-tools") as {
    get(toolName: string): any;
  };
  return registry.get(name);
}

describe("harness server integration: WP9 runtime config", () => {
  const reporter = installReporter("integration-server-wp9-config");
  const servers: HarnessServer[] = [];

  beforeAll(async () => {
    await writePlugin();
  });

  afterEach(async () => {
    while (servers.length) {
      await servers.pop()?.close().catch(() => undefined);
    }
  });

  afterAll(async () => {
    for (const key of MANAGED_PLUGIN_ENV) delete process.env[key];
    for (const [key, value] of previousPluginEnv) {
      if (value !== undefined) process.env[key] = value;
    }
    await removeDir(base);
    delete (globalThis as Record<string, unknown>)[stateKey];
  });

  void itReportsOnFailure(
    "STEP 1 - HTTP config update validates, persists, redacts status/inspect, and volatile updates do not unwind",
    async () => {
      const report = newReport();
      resetState();
      writePatch({});
      const server = await coldBoot("saa-4810-wp9-int-a", {
        patchPath,
      });
      servers.push(server);
      const baseUrl = serverUrl(server);
      const initial = await routeState(baseUrl);
      report.assertToBe(
        "https://default.example.test",
        initial.config?.endpoint,
        "route reads default config"
      );
      report.assertToBe(DEFAULT_SECRET, initial.config?.apiKey, "route reads default secret");
      const initialStatus = (
        await server.loader.status()
      ).find((entry) => entry.name === PLUGIN_NAME);
      report.assertToBe(
        REDACTED,
        initialStatus?.config?.current?.apiKey,
        "status redacts default secret"
      );
      report.assertToBe(
        false,
        JSON.stringify(initialStatus).includes(DEFAULT_SECRET),
        "status JSON omits default secret"
      );

      const updated = await request<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(PLUGIN_NAME)}/config`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ config: { apiKey: RUNTIME_SECRET } }),
        }
      );
      report.assertToBe(201, updated.status, "POST config status");
      report.assertToBe(
        REDACTED,
        updated.body?.config?.current?.apiKey,
        "POST response redacts secret"
      );
      report.assertToBe(
        false,
        JSON.stringify(updated.body).includes(RUNTIME_SECRET),
        "POST response JSON omits secret"
      );
      const stateAfterVolatile = await routeState(baseUrl);
      report.assertToBe(
        RUNTIME_SECRET,
        stateAfterVolatile.config?.apiKey,
        "plugin handler received new volatile secret"
      );
      report.assertToBe(1, stateAfterVolatile.registers, "volatile update did not re-register");
      report.assertToBe(0, stateAfterVolatile.unwinds, "volatile update did not unwind");
      report.assertToBe(
        RUNTIME_SECRET,
        readPatch().plugins?.config?.[PLUGIN_NAME]?.apiKey,
        "patch file persisted raw config"
      );

      const inspectTool = await currentTool("harness_inspect");
      const inspectOutput = await inspectTool.execute(
        { provider: "config", id: PLUGIN_NAME, detail: "full" },
        {
          sessionId: "wp9-int-inspect",
          workspaceRoot,
          workingDirectory: workspaceRoot,
        }
      );
      report.assertToBe(
        REDACTED,
        inspectOutput.meta?.current?.apiKey,
        "inspect config provider redacts current secret"
      );
      report.assertToBe(
        false,
        JSON.stringify(inspectOutput.meta).includes(RUNTIME_SECRET),
        "inspect config output omits raw secret"
      );
      const pluginDetail = await inspectTool.execute(
        { provider: "plugins", id: PLUGIN_NAME, detail: "full" },
        {
          sessionId: "wp9-int-inspect",
          workspaceRoot,
          workingDirectory: workspaceRoot,
        }
      );
      report.assertToBe(
        REDACTED,
        pluginDetail.meta?.items?.[0]?.configCurrent?.apiKey,
        "inspect plugin detail redacts current config"
      );
      report.assertToBe(
        false,
        JSON.stringify(pluginDetail.meta).includes(RUNTIME_SECRET),
        "inspect plugin detail omits raw secret"
      );

      const invalid = await request<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(PLUGIN_NAME)}/config`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ config: { retries: "many" }, merge: false }),
        }
      );
      report.assertToBe(400, invalid.status, "invalid config rejected with 400");
      const unknown = await request<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(PLUGIN_NAME)}/config`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ config: { unknownKey: true } }),
        }
      );
      report.assertToBe(400, unknown.status, "unknown key rejected with 400");
      report.assertToBe(
        RUNTIME_SECRET,
        server.loader.currentConfig(PLUGIN_NAME)?.apiKey,
        "rejected updates leave config unchanged"
      );
      await submitReport(reporter, report, {
        status: 201,
        data: { updated: updated.body, stateAfterVolatile },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - runtime config persists across a cold boot",
    async () => {
      const report = newReport();
      resetState();
      writePatch({
        plugins: {
          config: {
            [PLUGIN_NAME]: { apiKey: RUNTIME_SECRET, mode: "slow" },
          },
        },
      });
      const server = await coldBoot("saa-4810-wp9-int-b", {
        patchPath,
      });
      servers.push(server);
      const baseUrl = serverUrl(server);
      const state = await routeState(baseUrl);
      report.assertToBe(RUNTIME_SECRET, state.config?.apiKey, "boot config applied");
      report.assertToBe("slow", state.config?.mode, "boot mode applied");
      const status = (
        await server.loader.status()
      ).find((entry) => entry.name === PLUGIN_NAME);
      report.assertToBe(
        REDACTED,
        status?.config?.current?.apiKey,
        "cold boot status redacts secret"
      );
      const updated = await request<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(PLUGIN_NAME)}/config`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            config: { apiKey: WATCH_SECRET, mode: "fast" },
          }),
        }
      );
      report.assertToBe(201, updated.status, "runtime update before reboot");
      await server.close();
      servers.pop();
      const rebooted = await coldBoot("saa-4810-wp9-int-c", { patchPath });
      servers.push(rebooted);
      const rebootedUrl = serverUrl(rebooted);
      const rebootedState = await routeState(rebootedUrl);
      report.assertToBe(
        WATCH_SECRET,
        rebootedState.config?.apiKey,
        "persisted secret survives cold boot"
      );
      report.assertToBe(
        "fast",
        rebootedState.config?.mode,
        "persisted mode survives cold boot"
      );
      const rebootedStatus = (
        await rebooted.loader.status()
      ).find((entry) => entry.name === PLUGIN_NAME);
      report.assertToBe(
        REDACTED,
        rebootedStatus?.config?.current?.apiKey,
        "reboot status redacts secret"
      );
      report.assertToBe(true, rebootedStatus?.enabled, "plugin enabled after reboot");
      await submitReport(reporter, report, {
        status: 200,
        data: { rebootedState },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - activation failure rolls back config, persisted patch, and active behavior",
    async () => {
      const report = newReport();
      resetState();
      writePatch({});
      const server = await coldBoot("saa-4810-wp9-int-d", {
        patchPath,
      });
      servers.push(server);
      const baseUrl = serverUrl(server);
      const slow = await request<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(PLUGIN_NAME)}/config`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ config: { mode: "slow" } }),
        }
      );
      report.assertToBe(201, slow.status, "mode update applied");
      const failed = await request<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(PLUGIN_NAME)}/config`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            config: { endpoint: "https://fail.example.test" },
          }),
        }
      );
      report.assertToBe(500, failed.status, "activation failure status");
      report.assertToBe(
        false,
        JSON.stringify(failed.body).includes(FAIL_SECRET),
        "failure response redacts secret"
      );
      report.assertToBe(
        "https://default.example.test",
        server.loader.currentConfig(PLUGIN_NAME)?.endpoint,
        "in-memory config restored after failure"
      );
      report.assertToBe(
        undefined,
        readPatch().plugins?.config?.[PLUGIN_NAME]?.endpoint,
        "persisted patch restored after failure"
      );
      const state = await routeState(baseUrl);
      report.assertToBe(
        "https://default.example.test",
        state.config?.endpoint,
        "active behavior restored after failure"
      );
      report.assertToBe("slow", state.config?.mode, "previous mode kept after failure");
      const status = (
        await server.loader.status()
      ).find((entry) => entry.name === PLUGIN_NAME);
      report.assertToBe(true, status?.enabled, "plugin remains enabled");
      report.assertToBe("active", status?.state, "plugin remains active");
      await submitReport(reporter, report, {
        status: 500,
        data: { failed: failed.body, state },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - patch file watch applies config changes and reports restart-required for env-derived settings",
    async () => {
      const report = newReport();
      resetState();
      writePatch({});
      await waitForFsWatch([dirname(patchPath)]);
      const server = await coldBoot("saa-4810-wp9-int-e", {
        watch: true,
        patchPath,
      });
      servers.push(server);
      const baseUrl = serverUrl(server);
      const watchedPatch = {
        plugins: {
          config: {
            [PLUGIN_NAME]: { apiKey: WATCH_SECRET },
          },
        },
      };
      await writePatch(watchedPatch);
      const observed = await waitForWatchedChange(
        async () => ({
          current: server.loader.currentConfig(PLUGIN_NAME),
          status: (
            await server.loader.status()
          ).find((entry) => entry.name === PLUGIN_NAME),
          route: await routeState(baseUrl),
        }),
        (value) =>
          value.current?.apiKey === WATCH_SECRET &&
          value.status?.config?.current?.apiKey === REDACTED &&
          value.route?.config?.apiKey === WATCH_SECRET,
        async () => writePatch(watchedPatch),
        15000,
        50,
        300
      );
      report.assertToBe(
        WATCH_SECRET,
        observed.current?.apiKey,
        "patch watcher applied config"
      );
      report.assertToBe(
        REDACTED,
        observed.status?.config?.current?.apiKey,
        "watched status redacts config"
      );
      report.assertToBe(
        WATCH_SECRET,
        observed.route?.config?.apiKey,
        "watched config active in plugin"
      );
      report.assertToBe(
        undefined,
        observed.status?.requiresRestart,
        "reloadable config change needs no restart"
      );

      const restartPatch = {
        settings: { profile: "base" },
        plugins: {
          config: {
            [PLUGIN_NAME]: {
              apiKey: WATCH_SECRET,
              endpoint: "https://watched.example.test",
            },
          },
        },
      };
      await writePatch(restartPatch);
      const restarting = await waitForWatchedChange(
        async () => ({
          current: server.loader.currentConfig(PLUGIN_NAME),
          status: (
            await server.loader.status()
          ).find((entry) => entry.name === PLUGIN_NAME),
          restart: server.loader.restartStatus(),
        }),
        (value) =>
          value.current?.endpoint === "https://watched.example.test" &&
          value.status?.requiresRestart === true &&
          value.restart.requiresRestart === true &&
          String(value.status?.restartReason ?? "").includes("requires a restart"),
        async () => writePatch(restartPatch),
        15000,
        50,
        300
      );
      report.assertToBe(
        "https://watched.example.test",
        restarting.current?.endpoint,
        "watched non-volatile config applied"
      );
      report.assertToBe(
        true,
        restarting.status?.requiresRestart,
        "env-derived setting flags requiresRestart"
      );
      report.assertToContain(
        String(restarting.status?.restartReason ?? ""),
        "profile",
        "restart reason names the setting"
      );
      const inspectTool = await currentTool("harness_inspect");
      const inspected = await inspectTool.execute(
        { provider: "config" },
        {
          sessionId: "wp9-int-watch-inspect",
          workspaceRoot,
          workingDirectory: workspaceRoot,
        }
      );
      report.assertToBe(
        true,
        inspected.meta?.requiresRestart,
        "inspect config surfaces requiresRestart"
      );
      await waitFor(
        async () => server.loader.restartStatus().requiresRestart,
        (value) => value === true,
        2000
      );
      await submitReport(reporter, report, {
        status: 200,
        data: { observed, restarting },
      });
    }
  );
});
