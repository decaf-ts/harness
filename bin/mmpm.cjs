#!/usr/bin/env node
"use strict";

/**
 * `mmpm` — boot the clean harness with every first-party plugin enabled.
 *
 * Provenance: `mmpm` was referenced by the user but is not present anywhere in
 * the umbrella or the harness (filename, text, and git history are empty). This
 * file is the documented equivalent boot entrypoint; it lives at
 * `harness/bin/mmpm.cjs` and is wired as `npm run mmpm`.
 *
 * It boots from the built harness (`npm run build`) and:
 *   - uses a clean, dedicated data directory (wiped on each boot unless
 *     MMPM_KEEP_DATA=1), so the first-run experience is reproducible;
 *   - enables every built plugin package discovered under `plugins/*`;
 *   - loads plugins from their compiled source folders in place by default
 *     (`PLUGINS__MODE=source`, no npm-workspace symlinks required);
 *   - can boot the npm-module mode with `MMPM_PLUGIN_MODE=npm`; creator mode is
 *     intentionally unavailable there and must not fail boot.
 *
 * Environment overrides: MMPM_PLUGIN_MODE (source|npm), MMPM_DATA_DIR,
 * MMPM_KEEP_DATA (1 keeps the data dir), MMPM_PROFILE (default web), and any
 * regular HARNESS__* / PLUGINS__* variable.
 */

const { existsSync, readFileSync, readdirSync, rmSync, mkdirSync } = require(
  "node:fs"
);
const { join, resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { devHarnessHome } = require("./dev-home.cjs");

const harnessRoot = resolve(__dirname, "..");
const pluginRoot = join(harnessRoot, "plugins");
const nodeModulesRoot = join(harnessRoot, "node_modules");

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

function pluginEntryExists(directory, manifest) {
  const plugin = manifest?.decaf?.plugin;
  if (!plugin || plugin.reference === true) return false;
  const candidates = Array.isArray(plugin.bundles)
    ? plugin.bundles.filter((value) => typeof value === "string")
    : [plugin.entry, manifest.main].filter(
        (value) => typeof value === "string"
      );
  return candidates.some((candidate) => existsSync(join(directory, candidate)));
}

function discoverPluginNames(root) {
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const names = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const directory = join(root, entry.name);
    const manifest = readJson(join(directory, "package.json"));
    if (!manifest?.decaf?.plugin) continue;
    if (!pluginEntryExists(directory, manifest)) continue;
    names.push(manifest.name);
  }
  return names.sort();
}

function discoverNpmPluginNames(root) {
  const scope = join(root, "@decaf-ts");
  let entries;
  try {
    entries = readdirSync(scope, { withFileTypes: true });
  } catch {
    return [];
  }
  const names = [];
  for (const entry of entries) {
    const directory = join(scope, entry.name);
    const manifest = readJson(join(directory, "package.json"));
    if (!manifest?.decaf?.plugin) continue;
    if (!pluginEntryExists(directory, manifest)) continue;
    names.push(manifest.name);
  }
  return names.sort();
}

const requestedMode = String(process.env.MMPM_PLUGIN_MODE ?? "source")
  .trim()
  .toLowerCase();
const loadingMode = requestedMode === "npm" ? "npm" : "source";
if (requestedMode !== "source" && requestedMode !== "npm") {
  process.stderr.write(
    `mmpm: unknown MMPM_PLUGIN_MODE "${requestedMode}"; expected source or npm\n`
  );
  process.exitCode = 2;
  return;
}

const sourceNames = discoverPluginNames(pluginRoot);
const npmNames = discoverNpmPluginNames(nodeModulesRoot);
const enabledNames = sourceNames.length ? sourceNames : npmNames;
if (!enabledNames.length) {
  process.stderr.write(
    "mmpm: no built plugin packages found. Run `npm run build` and `npm run build:plugins` first.\n"
  );
  process.exitCode = 1;
  return;
}

const dataDir = resolve(
  process.env.MMPM_DATA_DIR ?? join(harnessRoot, ".harness", "mmpm")
);
if (process.env.MMPM_KEEP_DATA !== "1") {
  rmSync(dataDir, { recursive: true, force: true });
}
mkdirSync(dataDir, { recursive: true });

function setEnv(name, value, overwrite = false) {
  if (overwrite || process.env[name] === undefined) {
    process.env[name] = value;
  }
}

if (!process.env.HARNESS__DEFAULT_HOME?.trim()) {
  process.env.HARNESS__DEFAULT_HOME = devHarnessHome();
}
setEnv("PLUGINS__MODE", loadingMode, true);
setEnv("PLUGINS__ROOTS__0", nodeModulesRoot);
setEnv("PLUGINS__SOURCE_ROOTS__0", pluginRoot);
setEnv("PERSISTENCE__ROOT", dataDir, true);
setEnv("HARNESS__PROFILE", process.env.MMPM_PROFILE ?? "web", true);
setEnv("HARNESS__LLM__PROVIDER", "mock");
enabledNames.forEach((name, index) => {
  setEnv(`PLUGINS__ENABLED__${index}`, name, true);
});

// Prefer the ESM build: plugins are ESM packages, and the CJS integrations
// loader resolves a cache-busted plugin entry with require(file://...), which
// cannot load ESM-only plugin entries (for example the creator
// plugin). The ESM entry is what `bin/harness.cjs` boots too.
const esmServer = join(harnessRoot, "lib", "esm", "backend", "server", "index.js");
const cjsServer = join(harnessRoot, "lib", "cjs", "backend", "server", "index.cjs");
const serverModule = existsSync(esmServer) ? esmServer : cjsServer;
if (!existsSync(serverModule)) {
  process.stderr.write(
    "mmpm: the harness has not been built yet. Run `npm run build` first.\n"
  );
  process.exitCode = 1;
  return;
}

process.stdout.write(
  [
    "mmpm: booting the clean harness",
    `  loading mode : ${loadingMode}`,
    `  data dir     : ${dataDir}${process.env.MMPM_KEEP_DATA === "1" ? " (kept)" : " (clean)"}`,
    `  enabled      : ${enabledNames.length} plugin(s)`,
    ...enabledNames.map((name) => `    - ${name}`),
    "",
  ].join("\n")
);

async function main() {
  const serverExports = await import(pathToFileURL(serverModule).href);
  const startHarnessServer = serverExports.startHarnessServer;
  if (typeof startHarnessServer !== "function") {
    throw new Error(`server entry "${serverModule}" has no startHarnessServer export`);
  }
  // A clean harness ignores the operator patch overlay so previously persisted
  // enable/disable toggles cannot leak into the "all plugins enabled" boot.
  const server = await startHarnessServer({ patchPath: false });
  const statuses = await server.loader.status();
  const loaded = statuses.filter((entry) => entry.enabled);
  process.stdout.write(
    [
      "",
      `mmpm: harness listening on http://${server.host}:${server.port}`,
      `mmpm: resolved loading mode: ${server.loader.loadingMode}`,
      `mmpm: loaded plugins (${loaded.length}/${statuses.length}):`,
      ...statuses.map(
        (entry) =>
          `  - ${entry.name} [${entry.enabled ? "enabled" : "disabled"}] mode=${entry.loadingMode ?? "?"}${
            entry.error ? ` error=${entry.error}` : ""
          }`
      ),
      "",
    ].join("\n")
  );

  void serverExports.closeOnSignal(server);
}

main().catch((error) => {
  process.stderr.write(
    `mmpm: boot failed: ${error instanceof Error ? error.message : String(error)}\n`
  );
  process.exit(1);
});
