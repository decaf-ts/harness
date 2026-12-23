#!/usr/bin/env node
/* global process */
// Boots the REAL compiled harness with EVERY workspace plugin enabled, so the
// SAA-3802 real-client UI e2e can drive the production backend and the built
// Angular client together. No API mocks: `/plugins`, `/plugins/:id/detail`,
// `/plugins/ui-contributions`, plugin pages, panels and toggles are real.
import { existsSync, mkdtempSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PLUGIN_DIRS } from "./plugin-dirs.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_P9V_PORT ?? 3490);
const STATIC_PORT = Number(process.env.HARNESS_P9V_STATIC_PORT ?? 4490);
const BASE = `http://127.0.0.1:${PORT}`;

const PLUGINS = [
  "@decaf-ts/harness-audit",
  "@decaf-ts/harness-board",
  "@decaf-ts/harness-board-github",
  "@decaf-ts/harness-board-jira",
  "@decaf-ts/harness-usage",
  "@decaf-ts/harness-creator",
  "@decaf-ts/harness-dummy",
  "@decaf-ts/harness-evals",
  "@decaf-ts/harness-extensions-marketplace",
  "@decaf-ts/harness-files",
  "@decaf-ts/harness-genui",
  "@decaf-ts/harness-inbox",
  "@decaf-ts/harness-memory",
  "@decaf-ts/harness-modlens",
  "@decaf-ts/harness-office",
  "@decaf-ts/harness-projects",
  "@decaf-ts/harness-providers",
  "@decaf-ts/harness-runners",
  "@decaf-ts/harness-studio-agents",
  "@decaf-ts/harness-studio-workflows",
  "@decaf-ts/harness-terminal",
  "@decaf-ts/harness-workflow",
  "@decaf-ts/harness-workspaces",
];

async function resolveKey() {
  for (const name of ["CREATOR__WITH_AI__KEY", "ENCRYPTION_KEY", "CRYPTO__ENCRYPTION_KEY"]) {
    const value = process.env[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  for (const candidate of [
    join(ROOT, ".with-ai"),
    join(ROOT, "plugins", "creator", ".with-ai"),
    join(ROOT, "plugins", "creator", "tools", ".with-ai"),
  ]) {
    if (!existsSync(candidate)) continue;
    const value = (await readFile(candidate, "utf8")).trim();
    if (value) return value;
  }
  return undefined;
}

const key = await resolveKey();
if (!key) {
  console.error("P9-V real-client e2e: with-ai key not found; cannot boot the real server");
  process.exit(1);
}

process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = "warn";
process.env.HARNESS__HOME = mkdtempSync(join(tmpdir(), "saa3802-client-home-"));
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
process.env.CREATOR__WITH_AI__KEY = key;
PLUGINS.forEach((plugin, index) => {
  process.env[`PLUGINS__ENABLED__${index}`] = plugin;
});

const { startHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);

const server = await startHarnessServer({ pluginDirs: PLUGIN_DIRS });
const plugins = await (await fetch(`${BASE}/plugins`)).json();
const enabled = plugins.filter((entry) => entry.enabled).length;
console.log(`P9V_REAL_HARNESS_READY ${BASE} plugins=${plugins.length} enabled=${enabled}`);
if (enabled < PLUGINS.length) {
  console.error("P9-V real-client e2e: not every workspace plugin is enabled");
  await server.close();
  process.exit(1);
}

const shutdown = async () => {
  try {
    await server.close();
  } catch {
    // best-effort teardown
  }
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);
