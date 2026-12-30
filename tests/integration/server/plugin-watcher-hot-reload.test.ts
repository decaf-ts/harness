import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdirSync, mkdtempSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  waitFor,
  waitForFsWatch,
  waitForWatchedChange,
} from "../../unit/core/tools/support";
import {
  bootHarness,
  request,
  serverUrl,
  toolsOf,
} from "./server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const PLUGIN_NAME = "wp43-int-hot-plugin";
const TOOL_NAME = "wp43_int_hot_tool";
const ROUTE_PATH = "/wp43-hot/value";

const base = mkdtempSync(join(tmpdir(), "harness-wp43-int-"));
const sourceRoot = join(base, "source");
const emptyNpmRoot = join(base, "npm");
const workspaceRoot = join(base, "workspace");
const harnessHome = join(base, "home");
for (const directory of [sourceRoot, emptyNpmRoot, workspaceRoot, harnessHome]) {
  mkdirSync(directory, { recursive: true });
}

const managedKeys = Object.keys(process.env).filter((key) =>
  /^(PLUGINS__|HARNESS__PLUGINS__)/.test(key)
);
for (const key of [
  "HARNESS__LLM__PROVIDER",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__HOME",
]) {
  if (!managedKeys.includes(key)) managedKeys.push(key);
}
const previousEnv = new Map(
  managedKeys.map((key) => [key, process.env[key]])
);
for (const key of managedKeys) delete process.env[key];

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__PLUGINS__WATCH = "true";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

async function writeNested(directory: string, value: string): Promise<void> {
  await writeFile(
    join(directory, "nested.mjs"),
    `export const value = ${JSON.stringify(value)};\n`,
    "utf8"
  );
}

async function writeBrokenNested(directory: string): Promise<void> {
  await writeFile(
    join(directory, "nested.mjs"),
    "export const value = ;\n",
    "utf8"
  );
}

async function writeEntry(
  directory: string,
  name: string,
  toolName: string
): Promise<void> {
  const source = `import { value } from "./nested.mjs";
const parameters = { type: "object", properties: {}, additionalProperties: false };
const description = "WP4.3 integration hot reload fixture tool";
export const bundles = [{
  name: ${JSON.stringify(`${name}-bundle`)},
  register(ctx) {
    ctx.effect(ctx.tools.register({
      name: ${JSON.stringify(toolName)},
      description,
      parameters,
      definition() {
        return {
          name: ${JSON.stringify(toolName)},
          description,
          parameters,
          requiresApproval: false,
        };
      },
      async execute() { return "tool-output-" + value; },
    }));
    ctx.effect(ctx.registerRoute({
      method: "get",
      path: ${JSON.stringify(ROUTE_PATH)},
      handler(_req, res) {
        res.statusCode = 200;
        res.setHeader("content-type", "text/plain; charset=utf-8");
        res.end("route-output-" + value);
      },
    }));
  },
}];
`;
  await writeFile(join(directory, "entry.mjs"), source, "utf8");
}

async function writeHotPlugin(
  root: string,
  name: string,
  toolName: string,
  value: string
): Promise<string> {
  const directory = join(root, name);
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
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
            capabilities: ["tools", "controllers"],
            entry: "./entry.mjs",
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeNested(directory, value);
  await writeEntry(directory, name, toolName);
  return directory;
}

async function runTool(name: string): Promise<string | undefined> {
  const tool = (toolsOf() as unknown as { get(name: string): any }).get(name);
  if (!tool) return undefined;
  const output = await tool.execute(
    {},
    {
      sessionId: "wp43-int-tool-session",
      workspaceRoot,
      workingDirectory: workspaceRoot,
    }
  );
  return typeof output === "string" ? output : output?.content;
}

describe("harness server integration: WP4.3 opt-in plugin file-watch hot reload", () => {
  const reporter = installReporter("integration-server-plugin-watcher-hot-reload");
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let pluginDirectory = "";
  let serverClosed = false;

  async function pluginStatus() {
    return (await server.loader.status()).find(
      (entry) => entry.name === PLUGIN_NAME
    );
  }

  beforeAll(async () => {
    pluginDirectory = await writeHotPlugin(
      sourceRoot,
      PLUGIN_NAME,
      TOOL_NAME,
      "v1"
    );
    await waitForFsWatch([sourceRoot]);
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-4854-wp43-integration" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [emptyNpmRoot],
      pluginSourceRoots: [sourceRoot],
      pluginLoadingMode: "source",
      pluginDirs: [],
      enabledPlugins: [PLUGIN_NAME],
      plugins: { debounceMs: 40 },
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    if (!serverClosed) {
      await server?.close().catch(() => undefined);
    }
    await removeDir(base);
    for (const key of managedKeys) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  void itReportsOnFailure(
    "STEP 1 - HARNESS__PLUGINS__WATCH=true boots the server with an active watcher while the config default is off",
    async () => {
      const report = newReport();
      const { resolveHarnessBootConfig } = await import(
        "../../../src/backend/server/bootstrap"
      );
      const { env } = await import("../../../src/backend/core/config");

      const watcher = server.pluginWatcher.status();
      report.assertToBe(
        true,
        server.config.plugins.watch,
        "boot config watch enabled from HARNESS__PLUGINS__WATCH"
      );
      report.assertToBe(40, server.config.plugins.debounceMs, "boot debounce option");
      report.assertToBe(true, watcher.enabled, "watcher enabled at boot");
      report.assertToBe(true, watcher.active, "watcher active at boot");
      report.assertToBe(40, watcher.debounceMs, "watcher debounce");
      report.assertToContain(
        watcher.roots,
        sourceRoot,
        "watcher roots include plugin source root"
      );

      const shownEnv = process.env.HARNESS__PLUGINS__WATCH;
      const shownPluginsEnv = process.env.PLUGINS__WATCH;
      try {
        delete process.env.HARNESS__PLUGINS__WATCH;
        delete process.env.PLUGINS__WATCH;
        const defaults = resolveHarnessBootConfig({});
        report.assertToBe(
          false,
          defaults.plugins.watch,
          "HARNESS__PLUGINS__WATCH default resolves false"
        );
        report.assertToBe(
          150,
          defaults.plugins.debounceMs,
          "default debounce is 150ms"
        );
        report.assertToBe(
          false,
          env.plugins.watch,
          "env.plugins.watch default observable false"
        );

        process.env.HARNESS__PLUGINS__WATCH = "true";
        const fromEnv = resolveHarnessBootConfig({});
        report.assertToBe(
          true,
          fromEnv.plugins.watch,
          "HARNESS__PLUGINS__WATCH=true resolves true"
        );
      } finally {
        if (shownEnv === undefined) delete process.env.HARNESS__PLUGINS__WATCH;
        else process.env.HARNESS__PLUGINS__WATCH = shownEnv;
        if (shownPluginsEnv === undefined) delete process.env.PLUGINS__WATCH;
        else process.env.PLUGINS__WATCH = shownPluginsEnv;
      }

      await submitReport(reporter, report, {
        status: 200,
        data: {
          boot: server.config.plugins,
          watcher,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - editing the plugin nested module reloads route and tool output without a server restart",
    async () => {
      const report = newReport();
      const initialRoute = await request(`${baseUrl}${ROUTE_PATH}`);
      report.assertToBe(200, initialRoute.status, "initial route status");
      report.assertToBe(
        "route-output-v1",
        initialRoute.text.trim(),
        "initial route reads v1 nested module"
      );
      report.assertToBe(
        "tool-output-v1",
        await runTool(TOOL_NAME),
        "initial tool reads v1 nested module"
      );
      report.assertToBe(
        true,
        server.pluginWatcher.status().active,
        "watcher active before edit"
      );

      await writeNested(pluginDirectory, "v2");
      const observed = await waitForWatchedChange(
        async () => {
          const route = await request(`${baseUrl}${ROUTE_PATH}`);
          return {
            routeStatus: route.status,
            routeText: route.text.trim(),
            tool: await runTool(TOOL_NAME),
            status: await pluginStatus(),
            watcher: server.pluginWatcher.status(),
          };
        },
        (value) =>
          value.routeStatus === 200 &&
          value.routeText === "route-output-v2" &&
          value.tool === "tool-output-v2" &&
          value.status?.enabled === true,
        () => writeNested(pluginDirectory, "v2"),
        15000,
        50,
        200
      );
      const watcher = await waitFor(
        async () => server.pluginWatcher.status(),
        (status) => status.reloads >= 1 && status.lastReload?.ok === true,
        3000
      );

      report.assertToBe(200, observed.routeStatus, "reloaded route status");
      report.assertToBe(
        "route-output-v2",
        observed.routeText,
        "route output changed to v2 without restart"
      );
      report.assertToBe(
        "tool-output-v2",
        observed.tool,
        "tool output changed to v2 without restart"
      );
      report.assertToBe(true, observed.status?.enabled, "plugin remains enabled");
      report.assertToBe("active", observed.status?.state, "plugin remains active");
      report.assertToBe(
        "1.0.0",
        observed.status?.version,
        "plugin version unchanged without restart"
      );
      report.assertToBe(undefined, observed.status?.error, "no error after reload");
      report.assertToBe(
        undefined,
        observed.status?.requiresRestart,
        "no restart required after good reload"
      );
      report.assertToBe(
        true,
        watcher.reloads >= 1,
        "watcher reload count incremented"
      );
      report.assertToBe(
        true,
        watcher.lastReload?.ok === true,
        "watcher lastReload ok"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          route: observed.routeText,
          tool: observed.tool,
          status: observed.status,
          watcher,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - syntax failure keeps the previous route/tool serving and surfaces requiresRestart through plugin status and harness_inspect, then recovers",
    async () => {
      const report = newReport();
      await writeBrokenNested(pluginDirectory);
      const failed = await waitForWatchedChange(
        async () => ({
          status: await pluginStatus(),
          watcher: server.pluginWatcher.status(),
        }),
        (value) =>
          value.status?.requiresRestart === true &&
          typeof value.status.error === "string" &&
          value.status.error.includes("Failed to reload plugin") &&
          value.watcher.lastReload?.ok === false,
        () => writeBrokenNested(pluginDirectory),
        15000,
        50,
        200
      );

      report.assertToBe(true, failed.status?.enabled, "plugin stays enabled");
      report.assertToBe("active", failed.status?.state, "plugin stays active");
      report.assertToBeDefined(failed.status?.error, "status error present");
      report.assertToBe(
        true,
        failed.status?.requiresRestart,
        "status requiresRestart present"
      );
      report.assertToContain(
        String(failed.status?.restartReason ?? ""),
        "Failed to reload plugin",
        "status restartReason present"
      );
      report.assertToBe(
        true,
        failed.watcher.errors.some(
          (entry) =>
            entry.plugin === PLUGIN_NAME &&
            entry.message.includes("Failed to reload plugin")
        ),
        "watcher records failed reload error"
      );

      const oldRoute = await request(`${baseUrl}${ROUTE_PATH}`);
      report.assertToBe(200, oldRoute.status, "previous route still serves");
      report.assertToBe(
        "route-output-v2",
        oldRoute.text.trim(),
        "previous route output kept after failure"
      );
      report.assertToBe(
        "tool-output-v2",
        await runTool(TOOL_NAME),
        "previous tool output kept after failure"
      );

      const inspectTool = (
        toolsOf() as unknown as { get(name: string): any }
      ).get("harness_inspect");
      report.assertToBeDefined(inspectTool, "harness_inspect registered");
      const inspectOutput = await inspectTool.execute(
        {},
        {
          sessionId: "wp43-int-inspect",
          workspaceRoot,
          workingDirectory: workspaceRoot,
        }
      );
      const snapshot = inspectOutput?.meta ?? inspectOutput;
      report.assertToBe(
        true,
        snapshot?.pluginWatcher?.active,
        "inspect exposes active pluginWatcher"
      );
      report.assertToBe(
        true,
        (snapshot?.pluginWatcher?.roots ?? []).includes(sourceRoot),
        "inspect pluginWatcher rooted at plugin source root"
      );
      report.assertToBe(
        true,
        (snapshot?.pluginWatcher?.errors ?? []).some(
          (entry: Record<string, any>) =>
            entry.plugin === PLUGIN_NAME &&
            String(entry.message ?? "").includes("Failed to reload plugin")
        ),
        "inspect pluginWatcher errors expose failed reload"
      );
      report.assertToBe(
        false,
        snapshot?.pluginWatcher?.lastReload?.ok,
        "inspect pluginWatcher lastReload ok false"
      );
      const inspectedPlugin = (snapshot?.plugins ?? []).find(
        (entry: Record<string, any>) => entry.name === PLUGIN_NAME
      );
      report.assertToBe(
        true,
        inspectedPlugin?.requiresRestart,
        "inspect plugin status requiresRestart true"
      );
      report.assertToContain(
        String(inspectedPlugin?.restartReason ?? ""),
        "Failed to reload plugin",
        "inspect plugin restartReason present"
      );

      await writeNested(pluginDirectory, "v3");
      const recovered = await waitForWatchedChange(
        async () => {
          const route = await request(`${baseUrl}${ROUTE_PATH}`);
          return {
            routeStatus: route.status,
            routeText: route.text.trim(),
            tool: await runTool(TOOL_NAME),
            status: await pluginStatus(),
            watcher: server.pluginWatcher.status(),
          };
        },
        (value) =>
          value.routeStatus === 200 &&
          value.routeText === "route-output-v3" &&
          value.tool === "tool-output-v3" &&
          value.status?.error === undefined &&
          value.status?.requiresRestart === undefined &&
          value.watcher.lastReload?.ok === true,
        () => writeNested(pluginDirectory, "v3"),
        15000,
        50,
        200
      );

      report.assertToBe(
        "route-output-v3",
        recovered.routeText,
        "later good edit reloads route output"
      );
      report.assertToBe(
        "tool-output-v3",
        recovered.tool,
        "later good edit reloads tool output"
      );
      report.assertToBe(undefined, recovered.status?.error, "status error cleared");
      report.assertToBe(
        undefined,
        recovered.status?.requiresRestart,
        "requiresRestart cleared"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          failed: failed.status,
          inspectedPlugin,
          recovered: recovered.status,
          route: recovered.routeText,
          tool: recovered.tool,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - server.close stops the watcher and later file edits no longer trigger reloads",
    async () => {
      const report = newReport();
      report.assertToBe(
        true,
        server.pluginWatcher.status().active,
        "watcher active before close"
      );
      const reloadsBefore = server.pluginWatcher.status().reloads;
      const routeBefore = await request(`${baseUrl}${ROUTE_PATH}`);
      report.assertToBe(200, routeBefore.status, "route responds before close");

      await server.close();
      serverClosed = true;
      const stopped = server.pluginWatcher.status();
      report.assertToBe(false, stopped.active, "watcher inactive after close");
      report.assertToBe(false, stopped.enabled, "watcher disabled after close");
      report.assertToEqual([], stopped.roots, "watcher roots cleared after close");
      report.assertToEqual([], stopped.pending, "watcher pending cleared after close");

      await writeNested(pluginDirectory, "v4");
      await sleep(300);
      report.assertToBe(
        reloadsBefore,
        server.pluginWatcher.status().reloads,
        "edits after close do not increment reload count"
      );
      report.assertToBe(
        false,
        server.pluginWatcher.status().active,
        "watcher remains inactive after post-close edit"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          stopped,
          reloadsBefore,
          reloadsAfter: server.pluginWatcher.status().reloads,
        },
      });
    }
  );
});
