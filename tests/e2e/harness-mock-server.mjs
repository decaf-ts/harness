#!/usr/bin/env node
/* global process */
// Boots the REAL compiled harness server with the deterministic mock LLM
// provider for the Phase 6.4 session-panel journey (SAA-2714).
//
// Nothing is mocked here: the Nest controllers, session log, agent loop, and
// the `/sessions/:id/stream` SSE bridge are the production code. The mock LLM
// is the product's offline provider, so this exercises a real turn without a
// network model call. Persistence is RAM so each run starts clean.
//
// Env is applied before the server module is imported because the decaf
// environment is accumulated at import time.
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_MOCK_PORT ?? 3091);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4285);

process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
// Enable the first-party files plugin so the chat page's optional
// `/files/settings` probe succeeds instead of logging a baseline 404.
process.env.PLUGINS__ENABLED__0 = "@decaf-ts/harness-files";
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";

const { startHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "server", "index.js")).href
);

const server = await startHarnessServer();
console.log(`HARNESS_MOCK_READY http://127.0.0.1:${PORT}`);

const shutdown = async () => {
  try {
    await server.close();
  } catch {
    // best-effort teardown
  }
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);
