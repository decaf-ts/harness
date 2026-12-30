import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { WorkspaceCheck } from "./models";
import { inferredSetup, lockfileProgram } from "./setup";

/** Biggest file the suggestion reads, in bytes. */
const MAX_FILE_BYTES = 1024 * 1024;
/** Most checks a suggestion answers, the same limit `save` accepts. */
const MAX_CHECKS = 10;
/** Time limit of the suggested setup, in minutes. */
const SETUP_MINUTES = 30;
/** Time limit of each suggested check, in minutes. */
const CHECK_MINUTES = 10;
/** Scripts of `package.json` that become checks, in this order. */
const PACKAGE_SCRIPTS = ["typecheck", "lint", "test", "build"] as const;
/** Targets of `Makefile` that become checks, in this order. */
const MAKE_TARGETS = ["test", "lint"] as const;
/** Text of the default `test` script that `npm init` writes. */
const NPM_INIT_TEST = "Error: no test specified";

/**
 * @description The checks a folder suggests from its own files
 * @summary `setup` is the install of its lock file when there is one and a
 * real `package.json`; `setupMinutes` is 30; each check runs 10 minutes.
 * @interface CheckSuggestion
 * @category Tasks
 */
export interface CheckSuggestion {
  setup?: string;
  setupMinutes: number;
  checks: WorkspaceCheck[];
}

/** Reads a regular file without links up to {@link MAX_FILE_BYTES}; anything else is absent. */
async function readRegularFile(path: string): Promise<string | undefined> {
  try {
    const info = await lstat(path);
    if (info.isSymbolicLink() || !info.isFile()) return undefined;
    if (info.size > MAX_FILE_BYTES) return undefined;
    const content = await readFile(path);
    if (content.byteLength > MAX_FILE_BYTES) return undefined;
    return content.toString("utf8");
  } catch {
    return undefined;
  }
}

/** The `scripts` object of a `package.json` text, or `undefined` when it cannot be understood. */
function packageScripts(text: string): Record<string, unknown> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return undefined;
  }
  const scripts = (parsed as { scripts?: unknown }).scripts;
  if (
    scripts === null ||
    typeof scripts !== "object" ||
    Array.isArray(scripts)
  ) {
    return undefined;
  }
  return scripts as Record<string, unknown>;
}

/**
 * @description Suggest the checks of a folder from its own files, without changing or running anything
 * @summary Reads only real regular files up to 1 MiB; a link, a bigger file or
 * one that cannot be read or understood counts as absent. In order: the setup
 * of the lock file (`inferredSetup`, 30 minutes); `package.json` scripts
 * `typecheck`, `lint`, `test` and `build` that are non-blank text, run with the
 * program of the lock file (`npm` with none), `run <name>` and `test` for the
 * test script, leaving out the default script of `npm init` (one containing
 * `Error: no test specified`); `Makefile` targets `test` and `lint` (`make
 * <target>`, named `make-<target>` when the name is taken); `pytest` named in
 * `pyproject.toml` without case (`pytest`, named `test`, or `pytest` when the
 * name is taken). Each check runs 10 minutes and the list is cut at 10.
 * @param {string} folder - the folder of the repository.
 * @return {Promise<CheckSuggestion>} the setup, its minutes and the checks.
 * @function suggestChecks
 * @category Tasks
 */
export async function suggestChecks(folder: string): Promise<CheckSuggestion> {
  const checks: WorkspaceCheck[] = [];
  const names = new Set<string>();
  const add = (name: string, run: string): void => {
    if (names.has(name)) return;
    names.add(name);
    checks.push({ name, run, minutes: CHECK_MINUTES });
  };

  const setup = await inferredSetup(folder);

  const packageText = await readRegularFile(join(folder, "package.json"));
  const scripts =
    packageText === undefined ? undefined : packageScripts(packageText);
  if (scripts) {
    const program = await lockfileProgram(folder);
    for (const name of PACKAGE_SCRIPTS) {
      const value = scripts[name];
      if (typeof value !== "string" || !value.trim().length) continue;
      if (name === "test" && value.includes(NPM_INIT_TEST)) continue;
      add(name, name === "test" ? `${program} test` : `${program} run ${name}`);
    }
  }

  const makefile = await readRegularFile(join(folder, "Makefile"));
  if (makefile !== undefined) {
    for (const target of MAKE_TARGETS) {
      const line = new RegExp(`^${target}[ \\t]*:(?!=)`, "m");
      if (!line.test(makefile)) continue;
      add(names.has(target) ? `make-${target}` : target, `make ${target}`);
    }
  }

  const pyproject = await readRegularFile(join(folder, "pyproject.toml"));
  if (pyproject !== undefined && /pytest/i.test(pyproject)) {
    add(names.has("test") ? "pytest" : "test", "pytest");
  }

  return {
    ...(setup ? { setup } : {}),
    setupMinutes: SETUP_MINUTES,
    checks: checks.slice(0, MAX_CHECKS),
  };
}
