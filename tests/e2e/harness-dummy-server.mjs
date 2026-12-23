#!/usr/bin/env node
/* global process */
// Boots the REAL harness server for the SAA-3214 dummy-plugin acceptance e2e.
//
// This mirrors `harness-real-server.mjs`, but allowlists the in-tree dummy
// plugin alongside the creator plugin so the plugin's `registerController`
// mounts `GET /dummy/ping`. The plugin is only a reference (`decaf.plugin.reference`),
// so its folder is given to the server, and the built client does not have its screens.
//
// Readiness is gated on the acceptance surface itself: the process exits
// non-zero unless `/dummy/ping` answers `DUMMY PLUGIN OK`. That keeps the
// Playwright run from starting against a half-booted server.
//
// The with-ai key is read from the repo `.with-ai` (or the documented env
// order) and placed in `CREATOR__WITH_AI__KEY` before the server module is
// imported. It is never printed.
//
// Env:
//   HARNESS_REAL_PORT   real server port (default 3191)
//   HARNESS_STATIC_PORT static client origin allowed by CORS (default 4314)
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PLUGIN_DIRS } from "./plugin-dirs.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_REAL_PORT ?? 3191);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4314);
const BASE = `http://127.0.0.1:${PORT}`;

const EXPECTED_PING = "DUMMY PLUGIN OK";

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

// Environment is accumulated at import time, so set everything first.
process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";
// Allow the static client origin to call this API cross-origin.
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
// Isolate plugin enable/disable state from the shared `~/.decaf-harness` patch
// written by other runs, which would otherwise override the allowlist below.
process.env.HARNESS__HOME =
  process.env.DUMMY_HARNESS_HOME ?? join(tmpdir(), `harness-dummy-home-${PORT}`);
if (key) {
  process.env.CREATOR__WITH_AI__KEY = key;
} else {
  console.warn(
    "dummy-plugin e2e: with-ai key not found; creator plugin stays locked"
  );
}

const { startHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);

// Pass the allowlist explicitly: the array-shaped `PLUGINS__ENABLED__N` env
// proxy reports `length: 0`, so the option is the reliable channel.
const server = await startHarnessServer({
  pluginDirs: PLUGIN_DIRS,
  enabledPlugins: ["@decaf-ts/harness-creator", "@decaf-ts/harness-dummy"],
});

async function gate() {
  const ping = await fetch(`${BASE}/dummy/ping`);
  const body = await ping.text();
  if (ping.status !== 200 || body !== EXPECTED_PING) {
    console.error(
      `dummy-plugin e2e: GET /dummy/ping gate failed (status=${ping.status}, body=${JSON.stringify(
        body
      )})`
    );
    return false;
  }

  console.log(`REAL_DUMMY_GATE ${JSON.stringify({ ping: body })}`);
  return true;
}

if (!(await gate())) {
  await server.close();
  process.exit(1);
}

console.log(`REAL_HARNESS_READY ${BASE}`);

const shutdown = async () => {
  try {
    await server.close();
  } catch {
    // best-effort teardown
  }
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);
