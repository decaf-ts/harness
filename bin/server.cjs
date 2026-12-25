#!/usr/bin/env node
/**
 * Container/server launcher for `@decaf-ts/harness`.
 *
 * The package boots programmatically: `startHarnessServer()` builds the Nest
 * application, attaches persistence, applies plugin/profile/patch layers and
 * starts listening. This launcher exists so the Docker image (and `npm start`)
 * have a stable entrypoint, exactly like the template's `bin` entry.
 *
 * Prefers the ESM build: plugins are ESM packages, and the CJS build resolves
 * plugin snapshots against a second `@decaf-ts/core` instance whose adapter
 * registry does not carry the server's persistence adapter. `bin/harness.cjs`
 * and `bin/mmpm.cjs` boot the ESM tree for the same reason.
 */
"use strict";

const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");

const esm = join(__dirname, "..", "lib", "esm", "backend", "server", "index.js");
const cjs = join(__dirname, "..", "lib", "cjs", "backend", "server", "index.cjs");

function loadServer() {
  if (existsSync(esm)) return import(pathToFileURL(esm).href);
  if (existsSync(cjs)) return require(cjs);
  throw new Error(
    "harness server has not been built yet. Run `npm run build` first."
  );
}

Promise.resolve()
  .then(loadServer)
  .then(({ startHarnessServer }) => startHarnessServer())
  .then((server) => {
    console.log(`harness listening on http://${server.host}:${server.port}`);
    const shutdown = async () => {
      await server.close();
      process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    process.on("SIGHUP", shutdown);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
