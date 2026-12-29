#!/usr/bin/env node
/**
 * Builds the desktop `.deb` with one command: runs every prerequisite in
 * order (server build, plugin builds, client page, pack, `.deb`) and stops at
 * the first step that fails, naming it. It installs nothing: a missing tool or
 * dependency is reported before the first step runs. The path of the `.deb` is
 * the last line when every step passes.
 *
 * Usage: `npm run desktop:release` (or `node bin/desktop-release.mjs`).
 */
import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");

/** npm scripts run in order up to the `.deb`. */
export const RELEASE_STEPS = Object.freeze([
  "build",
  "build:plugins",
  "build:client",
  "desktop:pack",
  "desktop:deb",
]);

/** Commands the build calls and the desktop package cannot be built without. */
export const REQUIRED_COMMANDS = Object.freeze(["cargo", "dpkg-deb", "tar"]);

/**
 * Whether a command is executable on the present `PATH`.
 * @param {string} name - command name, without folder.
 * @param {string} [pathValue] - `PATH` value; `process.env.PATH` by default.
 * @returns {boolean} true when one `PATH` folder holds an executable of that name.
 */
export function commandExists(name, pathValue = process.env.PATH ?? "") {
  for (const folder of pathValue.split(delimiter)) {
    if (!folder) continue;
    try {
      accessSync(join(folder, name), constants.X_OK);
      return true;
    } catch {
      /* not in this folder */
    }
  }
  return false;
}

/**
 * Lists what is missing before the first step runs.
 * @param {string} root - repository root.
 * @param {(name: string) => boolean} [hasCommand] - command lookup; {@link commandExists} by default.
 * @returns {string[]} one message per missing command or dependency; empty when ready.
 */
export function missingRequirements(root, hasCommand = (name) => commandExists(name)) {
  const missing = [];
  for (const name of REQUIRED_COMMANDS) {
    if (!hasCommand(name)) missing.push(`missing command: ${name}`);
  }
  if (!existsSync(join(root, "node_modules"))) {
    missing.push("missing node_modules (this script installs nothing; copy it from an installed checkout)");
  } else if (!existsSync(join(root, "node_modules", ".bin", "ng"))) {
    missing.push("missing node_modules/.bin/ng (dependencies are not fully installed)");
  }
  return missing;
}

/**
 * Path of the `.deb` of the root `package.json` version.
 * @param {string} root - repository root.
 * @returns {string} absolute path of `desktop/decaf-harness_<version>_amd64.deb`.
 * @throws {Error} when the root manifest is missing or has no version.
 */
export function releaseDebPath(root) {
  const manifestPath = join(root, "package.json");
  if (!existsSync(manifestPath)) throw new Error(`missing ${manifestPath}`);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (!manifest.version) throw new Error(`package.json at ${root} has no version`);
  return join(root, "desktop", `decaf-harness_${manifest.version}_amd64.deb`);
}

/**
 * Runs the release steps in order, stopping at the first failure.
 * @param {object} [options] - release options.
 * @param {string} [options.root] - repository root; this checkout by default.
 * @param {readonly string[]} [options.steps] - npm scripts to run in order.
 * @param {(name: string, root: string) => { status: number|null, error?: Error }} [options.runStep]
 *   runs one npm script; the real `npm run <name>` by default.
 * @param {string[]} [options.missing] - requirements already found missing.
 * @param {(line: string) => void} [options.out] - stdout writer.
 * @param {(line: string) => void} [options.err] - stderr writer.
 * @returns {{ status: number, failedStep?: string, deb?: string, ran: string[] }} exit status, failing step, deb path and steps attempted.
 */
export function runRelease(options = {}) {
  const root = resolve(options.root ?? REPO_ROOT);
  const steps = options.steps ?? RELEASE_STEPS;
  const out = options.out ?? ((line) => process.stdout.write(`${line}\n`));
  const err = options.err ?? ((line) => process.stderr.write(`${line}\n`));
  const runStep =
    options.runStep ??
    ((name, cwd) => {
      const npm = process.platform === "win32" ? "npm.cmd" : "npm";
      return spawnSync(npm, ["run", name], { cwd, stdio: "inherit", env: process.env });
    });
  const missing = options.missing ?? missingRequirements(root);
  if (missing.length) {
    for (const problem of missing) err(`desktop-release: ${problem}`);
    err("desktop-release: preflight failed; nothing was run");
    return { status: 1, ran: [] };
  }
  const started = Date.now();
  const ran = [];
  for (let index = 0; index < steps.length; index += 1) {
    const name = steps[index];
    out(`desktop-release: step ${index + 1}/${steps.length} ${name}`);
    ran.push(name);
    let result;
    try {
      result = runStep(name, root);
    } catch (error) {
      result = { status: null, error };
    }
    if (result?.error || result?.status !== 0) {
      const reason = result?.error
        ? result.error.message
        : `exit ${result?.status ?? "unknown"}`;
      err(`desktop-release: step "${name}" failed (${reason})`);
      return { status: result?.status || 1, failedStep: name, ran };
    }
  }
  let deb;
  try {
    deb = releaseDebPath(root);
  } catch (error) {
    err(`desktop-release: ${error.message}`);
    return { status: 1, ran };
  }
  if (!existsSync(deb)) {
    err(`desktop-release: the build finished but ${deb} is missing`);
    return { status: 1, ran };
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  out(`desktop-release: built ${deb} in ${seconds}s`);
  return { status: 0, deb, ran };
}

const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const args = process.argv.slice(2);
  if (args.length > 0) {
    process.stderr.write(`desktop-release: unknown argument ${args[0]}\n`);
    process.exit(1);
  }
  process.exit(runRelease().status);
}
