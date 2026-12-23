#!/usr/bin/env node
/* global process */
// Boots the REAL harness server for the creator unlock real-backend e2e.
//
// Unlike `harness-fixture-server.mjs`, nothing here is mocked: this launches the
// compiled Harness server (ESM build, because the CJS build downlevels dynamic
// `import()` to `require()` and cannot load the ESM creator plugin) with the
// creator plugin allowlisted so `registerController` mounts `/creator/*`.
//
// The with-ai key is read from the repo `.with-ai` file (or the documented env
// order) and placed in `CREATOR__WITH_AI__KEY` *before* the server module is
// imported, so SAA-2463's env-at-boot path decrypts the gated subset. The boot
// status is printed key-free as a sanity gate; the spec then locks to a
// deterministic start. The key is never printed.
//
// Env:
//   HARNESS_REAL_PORT   real server port (default 3090)
//   HARNESS_STATIC_PORT static client origin allowed by CORS (default 4312)
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_REAL_PORT ?? 3090);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4312);
const BASE = `http://127.0.0.1:${PORT}`;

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
if (!key) {
  console.error("real-backend e2e: with-ai key not found; cannot boot the real server");
  process.exit(1);
}

// Environment is accumulated at import time, so set everything first.
process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";
process.env.PLUGINS__ENABLED__0 = "@decaf-ts/harness-creator";
// Allow the static client origin to call this API cross-origin.
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
// Env-at-boot unlock: CREATOR__WITH_AI__KEY is the first key in the order.
process.env.CREATOR__WITH_AI__KEY = key;

const { startHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);

const server = await startHarnessServer();

async function status() {
  const response = await fetch(`${BASE}/creator/status`);
  return response.json();
}

const boot = await status();
console.log(
  `REAL_BOOT_STATUS ${JSON.stringify({
    unlocked: boot.unlocked,
    source: boot.source,
    skills: boot.skills,
    revision: boot.revision,
  })}`
);
if (!boot.unlocked) {
  console.error(
    "real-backend e2e: env-at-boot unlock failed; the with-ai key or payload is not usable"
  );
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
