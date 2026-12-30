#!/usr/bin/env node
"use strict";

const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");

// Prefer the ESM build: plugins are ESM packages, and the CJS build of
// @decaf-ts/integrations 1.6.0 resolves a cache-busted plugin entry with
// require(file://...), which cannot load ESM. The ESM CLI loads the same
// program without that dual-format path.
const esm = join(__dirname, "..", "lib", "esm", "backend", "cli", "bin.js");
const cjs = join(__dirname, "..", "lib", "cjs", "backend", "cli", "bin.cjs");

if (existsSync(esm)) {
  void import(pathToFileURL(esm).href).catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`harness: ${message}\n`);
    process.exitCode = 1;
  });
} else if (existsSync(cjs)) {
  require(cjs);
} else {
  process.stderr.write(
    "harness: the CLI has not been built yet. Run `npm run build` first.\n"
  );
  process.exitCode = 1;
}
