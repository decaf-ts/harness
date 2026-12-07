#!/usr/bin/env node
"use strict";

const { existsSync } = require("node:fs");
const { join } = require("node:path");

const built = join(__dirname, "..", "..", "..", "lib", "cjs", "bin", "cli.cjs");

if (!existsSync(built)) {
  process.stderr.write(
    "harness: the CLI has not been built yet. Run `npm run build` in harness/ first.\n"
  );
  process.exitCode = 1;
} else {
  require(built);
}
