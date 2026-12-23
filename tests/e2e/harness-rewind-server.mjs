#!/usr/bin/env node
/* global process */
// Boots the REAL compiled harness server with the deterministic mock LLM
// provider for the SAA-4385 rewind message-action e2e.
//
// Nothing here is mocked: the Nest controllers, session log, agent loop, and
// the first-party `@decaf-ts/harness-rewind` plugin controller are production
// code. The mock LLM is the product's offline provider, so a real turn runs
// without a network model call. Persistence is RAM so each run starts clean.
//
// The SAME script boots both phases the spec needs, selected by env:
//   HARNESS_REWIND_ENABLED=1  -> rewind plugin enabled  (POST /sessions/:id/rewind)
//   HARNESS_REWIND_ENABLED=0  -> rewind plugin omitted  (route unmounted -> 404)
//
// Env:
//   HARNESS_MOCK_PORT      API port (default 3093)
//   HARNESS_STATIC_PORT    static client origin allowed by CORS (default 4287)
//   HARNESS_REWIND_ENABLED "1" (default) or "0"
//   HARNESS_REWIND_HOME    isolated harness home (default a tmp dir per port)
//
// Env is applied before the server module is imported because the decaf
// environment is accumulated at import time.
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_MOCK_PORT ?? 3093);
const STATIC_PORT = Number(process.env.HARNESS_STATIC_PORT ?? 4287);
const REWIND_ENABLED = process.env.HARNESS_REWIND_ENABLED !== "0";

process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
// Isolate plugin enable/disable state from the shared `~/.decaf-harness` patch
// written by other runs, which would otherwise override the allowlist below.
process.env.HARNESS__HOME =
  process.env.HARNESS_REWIND_HOME ??
  join(tmpdir(), `harness-rewind-home-${PORT}`);
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";

const { bootstrapHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);

// Files keeps the chat page's optional `/files/settings` probe from logging a
// baseline 404; terminal keeps the workflow controller's interaction read
// populated. Rewind is the surface under test and is only enabled in the
// enabled phase.
const enabledPlugins = [
  "@decaf-ts/harness-files",
  "@decaf-ts/harness-terminal",
];
if (REWIND_ENABLED) enabledPlugins.push("@decaf-ts/harness-rewind");

const server = await bootstrapHarnessServer({ enabledPlugins });

// The workflow controller's initial `load()` fetches pending terminal
// interactions even when the panel is closed. Keep an empty-list fallback so
// the read never 404s if the terminal plugin controller is not mounted.
server.app.use((request, response, next) => {
  const path = String(request.originalUrl ?? request.url ?? "").split("?")[0];
  if (request.method === "GET" && path === "/terminal/interactions") {
    response.status(200).json([]);
    return;
  }
  next();
});

await server.listen();
console.log(
  `HARNESS_REWIND_READY http://127.0.0.1:${PORT} rewind=${REWIND_ENABLED}`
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
