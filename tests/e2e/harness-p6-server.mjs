#!/usr/bin/env node
/* global process */
// Boots the REAL compiled harness server for the SAA-3560 P6 creator-runtime
// e2e suite.
//
// Mirrors `harness-dummy-server.mjs` but takes its allowlisted plugin set from
// `P6_PLUGINS` (comma-separated package names) so a suite can boot exactly the
// plugins it drives. Readiness is gated on `GET /plugins` answering 200 so a
// half-booted server never reaches a spec.
//
// Env:
//   P6_PLUGINS          comma-separated plugin package names to enable
//   HARNESS_REAL_PORT   real API port (default 3193)
//   HARNESS_STATIC_PORT static client origin allowed by CORS (default 4316)
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PLUGIN_DIRS } from "./plugin-dirs.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_REAL_PORT ?? 3193);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4316);
const BASE = `http://127.0.0.1:${PORT}`;

const PLUGINS = (process.env.P6_PLUGINS ?? "@decaf-ts/harness-creator,@decaf-ts/harness-dummy,@decaf-ts/harness-extensions-marketplace")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

const KEY_ENVS = [
  "CREATOR__WITH_AI__KEY",
  "ENCRYPTION_KEY",
  "CRYPTO__ENCRYPTION_KEY",
];

async function resolveKey() {
  for (const name of KEY_ENVS) {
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

process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
// Isolate plugin enable/disable state from the shared `~/.decaf-harness`
// patch written by other runs; each P6 server gets its own home.
process.env.HARNESS__HOME =
  process.env.P6_HARNESS_HOME ?? join(tmpdir(), `p6-harness-home-${PORT}`);
if (key) process.env.CREATOR__WITH_AI__KEY = key;

const { startHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);

// Pass the allowlist explicitly: the array-shaped `PLUGINS__ENABLED__N` env
// proxy reports `length: 0`, so the option is the reliable channel.
const server = await startHarnessServer({ enabledPlugins: PLUGINS, pluginDirs: PLUGIN_DIRS });

async function gate() {
  const response = await fetch(`${BASE}/plugins`);
  if (!response.ok) {
    console.error(`p6-server: GET /plugins gate failed (status=${response.status})`);
    return false;
  }
  const statuses = await response.json();
  const enabled = statuses.filter((entry) => entry.enabled).map((entry) => entry.name);
  console.log(`P6_PLUGIN_SERVER_READY ${JSON.stringify({ plugins: enabled })}`);
  return true;
}

if (!(await gate())) {
  await server.close();
  process.exit(1);
}

console.log(`P6_HARNESS_READY ${BASE}`);

const shutdown = async () => {
  try {
    await server.close();
  } catch {
    // best-effort teardown
  }
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);
