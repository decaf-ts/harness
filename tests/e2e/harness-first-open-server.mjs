#!/usr/bin/env node
/* global process */
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_FIRST_OPEN_API_PORT ?? 3171);
const STATIC_PORT = Number(process.env.HARNESS_FIRST_OPEN_STATIC_PORT ?? 4471);
const WORKSPACE_PARENT =
  process.env.HARNESS_FIRST_OPEN_ROOT ??
  join(tmpdir(), `saa4622-first-open-${PORT}`);
const WORKSPACE_ROOT =
  process.env.HARNESS_FIRST_OPEN_WORKSPACE_ROOT ??
  join(WORKSPACE_PARENT, "workspace");

mkdirSync(WORKSPACE_PARENT, { recursive: true });
mkdirSync(WORKSPACE_ROOT, { recursive: true });

process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
process.env.PERSISTENCE__ADAPTER = "fs";
process.env.PERSISTENCE__ROOT = join(WORKSPACE_PARENT, "data");
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";
process.env.HARNESS__HOME =
  process.env.HARNESS_FIRST_OPEN_HOME ??
  mkdtempSync(join(tmpdir(), `harness-saa-4622-home-${PORT}-`));
process.env.HARNESS__WORKSPACES__ROOTS = WORKSPACE_PARENT;
process.env.HARNESS__PROVIDERS__ALLOWED_HOSTS = "127.0.0.1";

const { startHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);

const server = await startHarnessServer({
  port: PORT,
  host: "127.0.0.1",
  enabledPlugins: [
    "@decaf-ts/harness-providers",
    "@decaf-ts/harness-projects",
    "@decaf-ts/harness-workspaces",
    "@decaf-ts/harness-files",
  ],
});

console.log(`HARNESS_FIRST_OPEN_READY http://127.0.0.1:${PORT}`);

const shutdown = async () => {
  try {
    await server.close();
  } catch {
    // best-effort teardown
  }
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);
