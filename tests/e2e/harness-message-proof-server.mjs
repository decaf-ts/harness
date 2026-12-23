#!/usr/bin/env node
/* global process */
// Boots the REAL compiled harness server for the message round-trip proof
// (`message-roundtrip.e2e.ts`).
//
// No fixture answers the harness routes: this imports the ESM build from
// `lib/esm` and starts it with the deterministic `mock` LLM provider (its
// default reply is `Mock response: <prompt>`), RAM persistence, a throwaway
// home, and CORS limited to the static client origin. No auth token is set, so
// the loopback bind stays trusted and the spec does not have to provision one.
//
// Env:
//   HARNESS_PROOF_API_PORT     API port (default 3098)
//   HARNESS_PROOF_STATIC_PORT  static client origin allowed by CORS (default 4319)
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const PORT = Number(process.env.HARNESS_PROOF_API_PORT ?? 3098);
const STATIC_PORT = Number(process.env.HARNESS_PROOF_STATIC_PORT ?? 4319);
const BASE = `http://127.0.0.1:${PORT}`;

// Environment is accumulated at import time, so set everything first.
process.env.HARNESS__PORT = String(PORT);
process.env.HARNESS__HOST = "127.0.0.1";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__HOME = mkdtempSync(join(tmpdir(), "harness-proof-home-"));
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.LOGGING__LEVEL = process.env.LOGGING__LEVEL ?? "warn";
process.env.HARNESS__CORS__ORIGINS = `http://127.0.0.1:${STATIC_PORT}`;
delete process.env.PLUGINS__ENABLED__0;
delete process.env.PLUGINS__ROOTS__0;
delete process.env.PLUGINS__DISABLED__0;

const { startHarnessServer } = await import(
  pathToFileURL(join(ROOT, "lib", "esm", "backend", "server", "index.js")).href
);

const server = await startHarnessServer();

const plugins = await (await fetch(`${BASE}/plugins`)).json();
if (!Array.isArray(plugins)) {
  console.error("message-proof e2e: the API did not answer GET /plugins");
  await server.close();
  process.exit(1);
}
console.log(`MESSAGE_PROOF_READY ${BASE}`);

const shutdown = async () => {
  try {
    await server.close();
  } catch {
    // best-effort teardown
  }
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);
