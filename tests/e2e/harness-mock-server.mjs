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
import { tmpdir } from "node:os";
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
// Isolate plugin enable/disable state from the shared `~/.decaf-harness` patch
// written by other runs, which would otherwise override the allowlist below.
process.env.HARNESS__HOME =
  process.env.HARNESS_MOCK_HOME ?? join(tmpdir(), `harness-mock-home-${PORT}`);
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";

const { bootstrapHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);

// Enable the first-party files plugin so the chat page's optional
// `/files/settings` probe succeeds instead of logging a baseline 404, and the
// terminal plugin so `/terminal` passes `pluginRouteGuard(["harness-terminal"])`
// (the array-shaped `PLUGINS__ENABLED__N` env proxy reports `length: 0`, so the
// explicit option is the reliable channel).
const server = await bootstrapHarnessServer({
  enabledPlugins: ["@decaf-ts/harness-files", "@decaf-ts/harness-terminal"],
});

// The workflow controller's initial `load()` fetches pending terminal
// interactions even when the panel is closed. Keep an empty-list fallback so
// the read never 404s (and never logs a console error) if the terminal plugin
// controller is not mounted for a given run.
server.app.use((request, response, next) => {
  const path = String(request.originalUrl ?? request.url ?? "").split("?")[0];
  if (request.method === "GET" && path === "/terminal/interactions") {
    response.status(200).json([]);
    return;
  }
  next();
});

await server.listen();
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
