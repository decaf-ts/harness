"use strict";

/**
 * The default harness home of the repository's development commands:
 * `HARNESS__DEFAULT_HOME` when it is set and not empty, otherwise
 * `<home>/.decaf-harness-dev`.
 *
 * The value is only a default: `HARNESS__HOME` from the person or the selected
 * env file still wins and locks the folder, and the person can change the
 * folder in Settings > General. Only repository scripts use this helper; the
 * installed `harness` command (`bin/harness.cjs`) keeps `~/.decaf-harness`.
 */
const { homedir } = require("node:os");
const { join } = require("node:path");

/**
 * Resolve the development default harness home.
 * @param {NodeJS.ProcessEnv} [env] - environment to read (defaults to `process.env`).
 * @returns {string} the trimmed `HARNESS__DEFAULT_HOME` when set and not empty, otherwise `<home>/.decaf-harness-dev`.
 */
function devHarnessHome(env = process.env) {
  const configured = env.HARNESS__DEFAULT_HOME?.trim();
  if (configured) return configured;
  return join(homedir(), ".decaf-harness-dev");
}

/**
 * Put the development default harness home in `HARNESS__DEFAULT_HOME` when it
 * is unset or empty. Never sets `HARNESS__HOME`, so the folder stays editable.
 * @param {NodeJS.ProcessEnv} [env] - environment to update (defaults to `process.env`).
 * @returns {string} the value left in `HARNESS__DEFAULT_HOME`.
 */
function applyDevHarnessHome(env = process.env) {
  const home = devHarnessHome(env);
  if (!env.HARNESS__DEFAULT_HOME?.trim()) env.HARNESS__DEFAULT_HOME = home;
  return home;
}

module.exports = { devHarnessHome, applyDevHarnessHome };
