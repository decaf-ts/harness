import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { existsSync, mkdtempSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-wp4-int-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-wp4-int-home-"));
const base = mkdtempSync(join(tmpdir(), "harness-wp4-int-"));
const pluginRoots = join(base, "plugins");
const sourceRoot = join(base, "source");
const installRoot = join(harnessHome, "plugins");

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

jest.setTimeout(120000);

interface RoutePluginOptions {
  version: string;
  value: string;
  failureMessage?: string;
  extraFile?: { name: string; content: string };
}

async function writeRoutePlugin(
  name: string,
  options: RoutePluginOptions
): Promise<string> {
  const directory = join(sourceRoot, name);
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: options.version,
        private: true,
        type: "module",
        decaf: {
          plugin: {
            apiVersion: 2,
            id: name,
            capabilities: ["controllers"],
            entry: "./entry.mjs",
          },
        },
      },
      null,
      2
    ),
    "utf8"
  );
  await writeFile(
    join(directory, "nested.mjs"),
    `export const value = ${JSON.stringify(options.value)};\n`,
    "utf8"
  );
  const routePath = `/wp4-int/${name}-${options.value}`;
  const registerBody =
    options.failureMessage !== undefined
      ? `throw new Error(${JSON.stringify(options.failureMessage)});`
      : `ctx.effect(ctx.registerRoute({
      method: "get",
      path: ${JSON.stringify(routePath)},
      handler(_req, res) {
        res.statusCode = 200;
        res.setHeader("content-type", "text/plain");
        res.end("route-output-" + value);
      },
    }));`;
  await writeFile(
    join(directory, "entry.mjs"),
    `import { value } from "./nested.mjs";\nexport const bundles = [{\n  name: ${JSON.stringify(`${name}-bundle`)},\n  register(ctx) {\n    ${registerBody}\n  },\n}];\n`,
    "utf8"
  );
  if (options.extraFile) {
    await writeFile(
      join(directory, options.extraFile.name),
      options.extraFile.content,
      "utf8"
    );
  }
  return directory;
}

async function corruptPackage(name: string): Promise<void> {
  const directory = join(sourceRoot, name);
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "package.json"),
    JSON.stringify(
      {
        name,
        version: "2.0.0",
        private: true,
        type: "module",
      },
      null,
      2
    ),
    "utf8"
  );
}

async function snapshotDigests(name: string): Promise<string[]> {
  const cacheRoot = join(installRoot, "module-cache", name);
  const entries = await readdir(cacheRoot, { withFileTypes: true }).catch(
    () => []
  );
  return entries
    .filter(
      (entry) => entry.isDirectory() && !entry.name.startsWith(".staging-")
    )
    .map((entry) => entry.name)
    .sort();
}

async function backupSnapshots(name: string): Promise<string[]> {
  const entries = await readdir(join(installRoot, ".backups", name)).catch(
    () => []
  );
  return entries.sort();
}

async function stagingDirectories(): Promise<string[]> {
  const entries = await readdir(installRoot).catch(() => []);
  return entries.filter((entry) => entry.startsWith(".staging-"));
}

function routePath(name: string, value: string): string {
  return `/wp4-int/${name}-${value}`;
}

describe("harness server integration: WP4 module reload and update rollback", () => {
  const reporter = installReporter("integration-server-plugin-update-wp4");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    await mkdir(pluginRoots, { recursive: true });
    await mkdir(sourceRoot, { recursive: true });
    await mkdir(installRoot, { recursive: true });
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-4850-wp4-integration" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [pluginRoots],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    await removeDir(base);
    for (const key of MANAGED_PLUGIN_ENV) delete process.env[key];
    for (const [key, value] of previousPluginEnv) {
      if (value !== undefined) process.env[key] = value;
    }
  });

  void itReportsOnFailure(
    "STEP 1 - multi-file ESM route plugin reloads nested output across update and old route answers 404",
    async () => {
      const report = newReport();
      const name = "wp4-int-esm-route";
      const source = await writeRoutePlugin(name, {
        version: "1.0.0",
        value: "v1",
      });
      const installed = await server.loader.install(source);
      report.assertToBe(false, installed.enabled, "installed disabled");

      const enabled = await request<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(name)}/enable`,
        { method: "POST" }
      );
      report.assertToBe(201, enabled.status, "enable status");
      report.assertToBe(true, enabled.body.enabled, "enabled response");

      const v1Route = await request(`${baseUrl}${routePath(name, "v1")}`);
      report.assertToBe(200, v1Route.status, "v1 route status");
      report.assertToBe(
        "route-output-v1",
        v1Route.text.trim(),
        "v1 route reads nested ESM value"
      );

      await writeRoutePlugin(name, { version: "2.0.0", value: "v2" });
      const updated = await server.loader.update(name);
      report.assertToBe("2.0.0", updated.version, "v2 version");
      report.assertToBe(true, updated.enabled, "v2 enabled");
      report.assertToBe("active", updated.state, "v2 active");

      const oldRoute = await request(`${baseUrl}${routePath(name, "v1")}`);
      report.assertToBe(404, oldRoute.status, "old v1 route removed");
      const newRoute = await request(`${baseUrl}${routePath(name, "v2")}`);
      report.assertToBe(200, newRoute.status, "new v2 route status");
      report.assertToBe(
        "route-output-v2",
        newRoute.text.trim(),
        "new v2 route returns updated nested ESM value"
      );
      const snapshots = await snapshotDigests(name);
      report.assertToBe(2, snapshots.length, "active + previous snapshots kept");
      report.assertToEqual([], await backupSnapshots(name), "backup discarded");

      await submitReport(reporter, report, {
        status: 200,
        data: { version: updated.version, snapshots },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - failed enabled update rolls back v1 route and reports PluginManagementError while removing v2 files",
    async () => {
      const report = newReport();
      const name = "wp4-int-rollback-on";
      const failureMessage = "wp4-integration-register-boom";
      const source = await writeRoutePlugin(name, {
        version: "1.0.0",
        value: "v1",
      });
      await server.loader.install(source);
      const enabled = await request<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(name)}/enable`,
        { method: "POST" }
      );
      report.assertToBe(201, enabled.status, "enable status");
      const before = await request(`${baseUrl}${routePath(name, "v1")}`);
      report.assertToBe(200, before.status, "v1 route works before update");
      report.assertToBe(
        "route-output-v1",
        before.text.trim(),
        "v1 route output before update"
      );
      const snapshotsBefore = await snapshotDigests(name);

      await writeRoutePlugin(name, {
        version: "2.0.0",
        value: "v2",
        failureMessage,
        extraFile: { name: "v2-marker.txt", content: "v2 only" },
      });
      let thrown: unknown;
      try {
        await server.loader.update(name);
      } catch (error: unknown) {
        thrown = error;
      }
      report.assertToBeDefined(thrown, "update rejected");
      report.assertToContain(
        String(thrown),
        "PluginManagementError",
        "error type reported"
      );
      report.assertToContain(
        String(thrown),
        failureMessage,
        "error contains original register failure"
      );
      report.assertToContain(
        String(thrown),
        "restored previous version 1.0.0",
        "error reports restored version"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe("1.0.0", status?.version, "status restored to v1");
      report.assertToBe(true, status?.enabled, "status enabled restored");
      report.assertToBe("active", status?.state, "status active");
      report.assertToBe(undefined, status?.error, "status error cleared");

      const restoredManifest = JSON.parse(
        await readFile(join(installRoot, name, "package.json"), "utf8")
      );
      report.assertToBe(
        "1.0.0",
        restoredManifest.version,
        "installed tree restored to v1"
      );
      report.assertToBe(
        false,
        existsSync(join(installRoot, name, "v2-marker.txt")),
        "v2 files removed from plugin directory"
      );
      const after = await request(`${baseUrl}${routePath(name, "v1")}`);
      report.assertToBe(200, after.status, "v1 route restored");
      report.assertToBe(
        "route-output-v1",
        after.text.trim(),
        "v1 route still returns v1 output after rollback"
      );
      report.assertToBe(
        404,
        (await request(`${baseUrl}${routePath(name, "v2")}`)).status,
        "v2 route never mounted"
      );
      report.assertToEqual(
        snapshotsBefore,
        await snapshotDigests(name),
        "failed v2 snapshot removed"
      );
      report.assertToEqual([], await backupSnapshots(name), "backup cleaned");
      report.assertToEqual(
        [],
        await stagingDirectories(),
        "no staging directory left behind"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          failure: String(thrown),
          status,
          restoredManifest,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - corrupt placement while disabled restores v1 inactive with no route and no backup left behind",
    async () => {
      const report = newReport();
      const name = "wp4-int-rollback-off";
      const source = await writeRoutePlugin(name, {
        version: "1.0.0",
        value: "v1",
      });
      const installed = await server.loader.install(source);
      report.assertToBe(false, installed.enabled, "installed disabled");
      report.assertToBe(
        404,
        (await request(`${baseUrl}${routePath(name, "v1")}`)).status,
        "disabled route answers 404 before update"
      );

      await corruptPackage(name);
      let thrown: unknown;
      try {
        await server.loader.update(name);
      } catch (error: unknown) {
        thrown = error;
      }
      report.assertToBeDefined(thrown, "corrupt placement rejected");
      report.assertToContain(
        String(thrown),
        "PluginManagementError",
        "error type reported"
      );
      report.assertToContain(
        String(thrown),
        "no decaf.plugin manifest",
        "error carries placement failure"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe("1.0.0", status?.version, "status restored to v1");
      report.assertToBe(false, status?.enabled, "plugin remains disabled");
      report.assertToBe("inactive", status?.state, "plugin remains inactive");
      report.assertToBe(undefined, status?.error, "status error cleared");

      const restoredManifest = JSON.parse(
        await readFile(join(installRoot, name, "package.json"), "utf8")
      );
      report.assertToBe(
        "1.0.0",
        restoredManifest.version,
        "installed tree restored to v1"
      );
      report.assertToBe(
        404,
        (await request(`${baseUrl}${routePath(name, "v1")}`)).status,
        "restored v1 stays inactive and non-routable"
      );
      report.assertToEqual([], await backupSnapshots(name), "backup cleaned");
      report.assertToEqual(
        [],
        await stagingDirectories(),
        "no staging directory left behind"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          failure: String(thrown),
          status,
          restoredManifest,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - failed register while disabled rolls back to v1 inactive, keeps v2 unroutable, and cleans backup",
    async () => {
      const report = newReport();
      const name = "wp4-int-rollback-off-register";
      const failureMessage = "wp4-integration-disabled-register-boom";
      const source = await writeRoutePlugin(name, {
        version: "1.0.0",
        value: "v1",
      });
      const installed = await server.loader.install(source);
      report.assertToBe(false, installed.enabled, "installed disabled");
      const enabled = await request<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(name)}/enable`,
        { method: "POST" }
      );
      report.assertToBe(201, enabled.status, "enable status");
      const disabled = await request<Record<string, any>>(
        `${baseUrl}/plugins/${encodeURIComponent(name)}/disable`,
        { method: "POST" }
      );
      report.assertToBe(201, disabled.status, "disable status");
      report.assertToBe(false, disabled.body.enabled, "disabled before update");
      report.assertToBe(
        404,
        (await request(`${baseUrl}${routePath(name, "v1")}`)).status,
        "disabled v1 route answers 404 before update"
      );
      const snapshotsBefore = await snapshotDigests(name);

      await writeRoutePlugin(name, {
        version: "2.0.0",
        value: "v2",
        failureMessage,
        extraFile: { name: "v2-marker.txt", content: "v2 only" },
      });
      let thrown: unknown;
      try {
        await server.loader.update(name);
      } catch (error: unknown) {
        thrown = error;
      }
      report.assertToBeDefined(thrown, "update rejected");
      report.assertToContain(
        String(thrown),
        "PluginManagementError",
        "error type reported"
      );
      report.assertToContain(
        String(thrown),
        failureMessage,
        "error contains original register failure"
      );
      report.assertToContain(
        String(thrown),
        "restored previous version 1.0.0",
        "error reports restored version"
      );

      const status = (await server.loader.status()).find(
        (entry) => entry.name === name
      );
      report.assertToBe("1.0.0", status?.version, "status restored to v1");
      report.assertToBe(false, status?.enabled, "plugin remains disabled");
      report.assertToBe("inactive", status?.state, "state remains inactive");
      report.assertToBe(undefined, status?.error, "status error cleared");

      const restoredManifest = JSON.parse(
        await readFile(join(installRoot, name, "package.json"), "utf8")
      );
      report.assertToBe(
        "1.0.0",
        restoredManifest.version,
        "installed tree restored to v1"
      );
      report.assertToBe(
        false,
        existsSync(join(installRoot, name, "v2-marker.txt")),
        "v2 files removed from plugin directory"
      );
      report.assertToBe(
        404,
        (await request(`${baseUrl}${routePath(name, "v1")}`)).status,
        "restored v1 stays inactive and non-routable"
      );
      report.assertToBe(
        404,
        (await request(`${baseUrl}${routePath(name, "v2")}`)).status,
        "failed v2 route never mounted"
      );
      report.assertToEqual(
        snapshotsBefore,
        await snapshotDigests(name),
        "failed v2 snapshot removed"
      );
      report.assertToEqual([], await backupSnapshots(name), "backup cleaned");
      report.assertToEqual(
        [],
        await stagingDirectories(),
        "no staging directory left behind"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          failure: String(thrown),
          status,
          restoredManifest,
          snapshotsBefore,
        },
      });
    }
  );
});
