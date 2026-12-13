#!/usr/bin/env node
/* global process */
// Boots one REAL compiled harness server phase for the SAA-4439 providers-page
// E2E. Nothing here is mocked: the Nest controllers, B4 `/providers` store, and
// plugin loading are production code. Three phases are launched by the
// Playwright config, each on its own port and `HARNESS__HOME`:
//
//   - enabled   : providers plugin allowlisted, no egress host allowlist
//                 (used for CRUD, credential redaction and the SSRF failure)
//   - allowlist : providers plugin allowlisted plus
//                 `HARNESS__PROVIDERS__ALLOWED_HOSTS=127.0.0.1` and the test CA
//                 in `NODE_EXTRA_CA_CERTS` (used for the success connection)
//   - disabled  : providers plugin NOT allowlisted (absent-state proof)
//
// Persistence is RAM and the LLM is the product's deterministic mock provider,
// so a phase starts clean and needs no network model call.
//
// Env is applied before the server module is imported because the decaf
// environment is accumulated at import time.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_PROVIDERS_API_PORT ?? 3131);
const STATIC_PORT = Number(process.env.HARNESS_PROVIDERS_STATIC_PORT ?? 4401);
const enabled = process.env.HARNESS_PROVIDERS_PLUGIN !== "off";

process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";
// Isolate plugin enable/disable state from the shared `~/.decaf-harness` patch
// written by other runs, which would otherwise override the allowlist below.
process.env.HARNESS__HOME =
  process.env.HARNESS_PROVIDERS_HOME ??
  mkdtempSync(join(tmpdir(), `harness-providers-home-${PORT}-`));
if (enabled) {
  process.env.PLUGINS__ENABLED__0 = "@decaf-ts/harness-providers";
}

const { startHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "server", "index.js")).href
);

// The array-shaped `PLUGINS__ENABLED__N` env proxy reports `length: 0`, so the
// explicit option is the reliable channel; the env var above documents the
// same allowlist for anyone inspecting the phase process.
const server = await startHarnessServer({
  port: PORT,
  host: "127.0.0.1",
  enabledPlugins: enabled ? ["@decaf-ts/harness-providers"] : [],
});

console.log(
  `HARNESS_PROVIDERS_READY http://127.0.0.1:${PORT} plugin=${
    enabled ? "providers" : "none"
  }`
);

const shutdown = async () => {
  try {
    await server.close();
  } catch {
    // best-effort teardown
  }
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);
