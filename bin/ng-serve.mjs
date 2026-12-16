#!/usr/bin/env node
/**
 * Development entry point: regenerate the frontend environment, then start the
 * API and Angular dev servers together.
 *
 * Steps:
 * 1. Select the env file: `--env <name>` picks `.env.<name>` at the repository
 *    root, falling back to `.env.local` with a warning when that file is
 *    absent; with no flag the default is `.env.local`. A missing `.env.local`
 *    is left to `bin/patch-env.mjs`, which then uses the template defaults.
 * 2. Apply the frontend environment patch from the selected file (skipped with
 *    `--no-patch`).
 * 3. Spawn the `concurrently` command, loading the same env file in the API
 *    process, forwarding SIGINT/SIGTERM, and exiting with the child's code.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { main as patchEnv } from "./patch-env.mjs";

const root = process.cwd();
const args = process.argv.slice(2);

let skipPatch = false;
let envName;

for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--no-patch") {
    skipPatch = true;
  } else if (arg === "--env") {
    envName = args[index + 1];
    index += 1;
    if (!envName || !/^[A-Za-z0-9_.-]+$/.test(envName)) {
      console.error("harness: --env requires a name (letters, digits, . _ -)");
      process.exit(2);
    }
  }
}

let envFile = envName ? `.env.${envName}` : ".env.local";
if (!existsSync(join(root, envFile))) {
  if (envName) {
    console.error(`harness: env file ${envFile} not found; using .env.local`);
    envFile = ".env.local";
  }
}

console.log(`harness: using env file ${envFile}`);

if (!skipPatch) {
  patchEnv(envFile);
}

const command =
  'concurrently -k -n api,web "HARNESS__CORS__ORIGINS=${HARNESS__CORS__ORIGINS:-http://127.0.0.1:4210,http://localhost:4210} node --env-file-if-exists=' +
  envFile +
  ' bin/harness.cjs web" "cd frontend && ng serve"';

const child = spawn(command, {
  shell: true,
  stdio: "inherit",
  env: process.env,
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}

child.on("error", (error) => {
  console.error(`harness: failed to start concurrently: ${error.message}`);
  process.exit(1);
});

child.on("exit", (code) => process.exit(code ?? 1));
