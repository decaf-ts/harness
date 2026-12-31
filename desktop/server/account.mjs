#!/usr/bin/env node
/**
 * Desktop account command: creates the account of the app's own data folder or
 * replaces its password.
 *
 * The installed package carries the compiled harness server and not the
 * command line launcher, so this script resolves the same data folder the
 * desktop server uses (XDG_DATA_HOME or ~/.local/share, then
 * `decaf-harness/db`, passed as PERSISTENCE__ROOT exactly as the shell does)
 * and runs `harness account set` against it. The password is typed twice on a
 * terminal or read from standard input; it is never an argument or an
 * environment variable. The person's HARNESS__/PERSISTENCE__/PLUGINS__/LLM__/
 * LOGGING__ variables are dropped first, as the shell does for the server.
 *
 * Usage: node account.mjs [--username <name>]
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/**
 * The persistence folder of the desktop app: `<data>/decaf-harness/db`, where
 * `<data>` is XDG_DATA_HOME when it is absolute, else `~/.local/share`.
 * @param {Record<string, string | undefined>} [env] environment lookup.
 * @param {string} [home] home folder.
 * @return {string} absolute path of the app data folder.
 */
export function resolveDesktopDbFolder(env = process.env, home = homedir()) {
  const configured = env.XDG_DATA_HOME;
  const data = configured && isAbsolute(configured) ? configured : join(home, ".local", "share");
  return join(data, "decaf-harness", "db");
}

function firstExisting(candidates) {
  return candidates.find((candidate) => existsSync(candidate));
}

function isMain() {
  const entry = process.argv[1];
  if (!entry) return false;
  return resolve(entry) === resolve(fileURLToPath(import.meta.url));
}

async function main() {
  const cliModule = firstExisting([
    join(here, "lib", "esm", "backend", "cli", "index.js"),
    resolve(here, "..", "..", "lib", "esm", "backend", "cli", "index.js"),
  ]);
  if (!cliModule) {
    process.stderr.write("harness: the compiled harness command line is missing from the package\n");
    return 1;
  }
  for (const key of Object.keys(process.env)) {
    if (/^(HARNESS__|PERSISTENCE__|PLUGINS__|LLM__|LOGGING__)/.test(key)) delete process.env[key];
  }
  process.env.PERSISTENCE__ROOT = resolveDesktopDbFolder();
  const { runCli } = await import(pathToFileURL(cliModule).href);
  return runCli(["node", "harness", "account", "set", ...process.argv.slice(2)]);
}

if (isMain()) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`harness: ${message}\n`);
      process.exitCode = 1;
    });
}
