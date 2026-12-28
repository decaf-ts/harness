"use strict";

/**
 * The harness home of the repository's development commands: `HARNESS__HOME`
 * when it is set and not empty, otherwise `<home>/.decaf-harness-dev`.
 *
 * Only repository scripts use this helper; the installed `harness` command
 * (`bin/harness.cjs`) keeps `~/.decaf-harness`. A value in the selected env
 * file still wins because it is loaded by Node into the server afterwards.
 */
const { homedir } = require("node:os");
const { join } = require("node:path");

/**
 * Resolve the development harness home.
 * @param {NodeJS.ProcessEnv} [env] - environment to read (defaults to `process.env`).
 * @returns {string} the trimmed `HARNESS__HOME` when set and not empty, otherwise `<home>/.decaf-harness-dev`.
 */
function devHarnessHome(env = process.env) {
  const configured = env.HARNESS__HOME?.trim();
  if (configured) return configured;
  return join(homedir(), ".decaf-harness-dev");
}

/**
 * Put the development harness home in `HARNESS__HOME` when it is unset or empty.
 * @param {NodeJS.ProcessEnv} [env] - environment to update (defaults to `process.env`).
 * @returns {string} the value left in `HARNESS__HOME`.
 */
function applyDevHarnessHome(env = process.env) {
  const home = devHarnessHome(env);
  if (!env.HARNESS__HOME?.trim()) env.HARNESS__HOME = home;
  return home;
}

module.exports = { devHarnessHome, applyDevHarnessHome };
