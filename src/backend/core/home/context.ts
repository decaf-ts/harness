import { realpathSync } from "node:fs";
import { lstat, realpath, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { Service } from "@decaf-ts/core";
import { expandHarnessHomePath, setHarnessHomeProtectedPlaces } from "./locations";
import { HarnessHomeError } from "./errors";
import type {
  HarnessHomeChecks,
  HarnessHomeOptions,
  HarnessHomeRuntimeContext,
  RegistryLike,
} from "./interfaces";

let runtimeContext: HarnessHomeRuntimeContext = {};

/**
 * @description Record the server root and persistence root of the running server
 * @summary Used by `chooseHarnessHome` when its caller passes no explicit roots.
 * @param {HarnessHomeRuntimeContext} context - roots of the booted server.
 * @return {void}
 * @function configureHarnessHomeContext
 * @category Home
 */
export function configureHarnessHomeContext(
  context: HarnessHomeRuntimeContext
): void {
  runtimeContext = { ...context };
}
function envOf(options?: HarnessHomeOptions): NodeJS.ProcessEnv {
  return options?.env ?? process.env;
}

export function homeOf(options?: HarnessHomeOptions): string {
  if (options?.homeDir) return options.homeDir;
  const fromEnv = envOf(options).HOME?.trim();
  return fromEnv || homedir();
}

export function platformOf(options?: HarnessHomeOptions): NodeJS.Platform {
  return options?.platform ?? process.platform;
}

export function absolute(value: string, home: string): string {
  const expanded = expandHarnessHomePath(value.trim(), home);
  return isAbsolute(expanded) ? resolve(expanded) : resolve(expanded);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function errorCode(error: unknown): string {
  return (error as NodeJS.ErrnoException | undefined)?.code ?? "";
}
/** Canonical absolute path: the real path of the existing part plus the missing tail. */
export async function canonicalize(path: string): Promise<string> {
  const target = resolve(path);
  const missing: string[] = [];
  let cursor = target;
  for (;;) {
    try {
      const real = await realpath(cursor);
      return missing.length ? join(real, ...missing.reverse()) : real;
    } catch (error: unknown) {
      if (errorCode(error) !== "ENOENT") return target;
      const parent = dirname(cursor);
      if (parent === cursor) return target;
      missing.push(basename(cursor));
      cursor = parent;
    }
  }
}

/** Synchronous canonical path: real path of the existing part plus missing tail. */
export function canonicalizeSync(path: string): string {
  const target = resolve(path);
  const missing: string[] = [];
  let cursor = target;
  for (;;) {
    try {
      const real = realpathSync(cursor);
      return missing.length ? join(real, ...missing.reverse()) : real;
    } catch (error: unknown) {
      if (errorCode(error) !== "ENOENT") return target;
      const parent = dirname(cursor);
      if (parent === cursor) return target;
      missing.push(basename(cursor));
      cursor = parent;
    }
  }
}

export function uniquePaths(values: readonly string[]): string[] {
  const out: string[] = [];
  for (const value of values) if (value && !out.includes(value)) out.push(value);
  return out;
}
export function recordError(file: string, problem: string): HarnessHomeError {
  return new HarnessHomeError(
    "HARNESS_HOME_RECORD_INVALID",
    `The harness folder record "${file}" cannot be read (${problem}). ` +
      "Restore or mount that file, or start the harness with HARNESS__HOME set to the folder to use."
  );
}

export function unknownActiveError(
  file: string,
  folder: string
): HarnessHomeError {
  return new HarnessHomeError(
    "HARNESS_HOME_RECORD_INVALID",
    `The harness folder record "${file}" names "${folder}" as the folder in use, which is not an earlier folder of this record. ` +
      "Restore the record or mount that folder, or start the harness with HARNESS__HOME set to the folder to use."
  );
}

export function folderMissingError(
  folder: string,
  detail: string,
  envSet = false
): HarnessHomeError {
  return new HarnessHomeError(
    "HARNESS_HOME_FOLDER_MISSING",
    envSet
      ? `HARNESS__HOME points to "${folder}", which ${detail}. ` +
          "Mount or restore that folder, or set HARNESS__HOME to a folder that exists."
      : `The harness folder "${folder}" ${detail}. ` +
          "Mount or restore that folder, or start the harness with HARNESS__HOME set to the folder to use."
  );
}
export function registry(options?: HarnessHomeOptions): RegistryLike | undefined {
  if (options?.useRegistry === false) return undefined;
  try {
    return Service.get("harness-workspace-registry") as unknown as RegistryLike;
  } catch {
    return undefined;
  }
}
export function defaultChecks(options?: HarnessHomeOptions): HarnessHomeChecks {
  const serverRoot = resolve(
    options?.serverRoot ?? runtimeContext.serverRoot ?? process.cwd()
  );
  const persistenceRoot = resolve(
    options?.persistenceRoot ??
      runtimeContext.persistenceRoot ??
      join(process.cwd(), ".harness", "data")
  );
  const allowedRoots = options?.allowedRoots
    ? [...options.allowedRoots]
    : uniquePaths([serverRoot, homeOf(options), tmpdir()]);
  const workspaces = options?.workspaces ? [...options.workspaces] : [];
  return {
    allowedRoots,
    workspaces,
    serverRoot,
    persistenceRoot,
  };
}
export async function existsDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export async function statKind(
  path: string
): Promise<"missing" | "dangling" | "directory" | "other" | "error"> {
  try {
    const info = await stat(path);
    return info.isDirectory() ? "directory" : "other";
  } catch (error: unknown) {
    if (errorCode(error) === "ENOENT") {
      try {
        if ((await lstat(path)).isSymbolicLink()) return "dangling";
      } catch {
        // A missing path is not a link.
      }
      return "missing";
    }
    return "error";
  }
}
export function markProtectedPlaces(places: readonly string[]): void {
  setHarnessHomeProtectedPlaces(places);
}
