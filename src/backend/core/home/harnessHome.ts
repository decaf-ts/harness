/**
 * @module home/harnessHome
 * @description The one owner of the global folder of the harness (`HARNESS__HOME`)
 * @summary Resolves the folder at start in a fixed order: the non-empty
 * `HARNESS__HOME` environment variable wins (the field is then read only), then
 * the stored choice kept outside the folder in the OS config folder, then the
 * default `~/.decaf-harness` (an explicit `defaultHome` start option or
 * `HARNESS__DEFAULT_HOME` change only that default, never make it read-only).
 * Resolution, copy, verify, record and switch run
 * under one exclusive lock beside `home.json`; a second server waits a bounded
 * time and reads the record again. A stored choice different from the folder in
 * use is copied at the next start through a sibling staging folder whose path
 * is written in the record, verified entry by entry (type, mode, size, stream
 * SHA-256 and link target, with links into the source rewritten to the target)
 * and renamed into place. The record names the new folder before the switch.
 * A missing recorded folder, or a record that is cut, empty, unreadable or of a
 * newer version, stops the start with a clear message; only the default may be
 * missing. A missing record file is the normal first run. An earlier folder
 * named by the record may be chosen again: its older content is set aside by a
 * rename beside it as `<folder>.previous-<date>`, never deleted.
 */
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, readFileSync, realpathSync, statSync } from "node:fs";
import { constants as fsConstants, existsSync } from "node:fs";
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  realpath,
  rename,
  rm,
  rmdir,
  stat,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Service } from "@decaf-ts/core";
import {
  endedBeforeReboot,
  newLockOwner,
  ownerState,
  parseLockOwner,
  type LockOwner,
} from "../persistence/lockOwner";
import {
  createLockFile,
  LOCK_RETRY_MS,
  readLockFile,
  removeDeadLockByClaim,
  removeOwnLockFile,
  type FoundLock,
} from "../persistence/lockFile";
import {
  configureHarnessHomeLocation,
  currentResolvedHarnessHome,
  defaultHarnessHome,
  expandHarnessHomePath,
  harnessHomeConfigDir,
  harnessHomeConfigFile,
  harnessHomeEnv,
  resolveHarnessHome,
  setHarnessHomeProtectedPlaces,
  setResolvedHarnessHome,
  type HarnessHomeEnvOptions,
  type HarnessHomeLocationOptions,
} from "./locations";
import {
  isFilesystemRoot,
  isForbiddenBaseWorkspaceRoot,
  isSameOrInside,
} from "../workspace/paths";
import { HarnessHomeError } from "./errors";
import type {
  HarnessHomeReason,
  HarnessHomeSource,
  HarnessHomeState,
} from "../../../shared/home";

export {
  configureHarnessHomeLocation,
  defaultHarnessHome,
  harnessHomeConfigDir,
  harnessHomeConfigFile,
  harnessHomeEnv,
};
export type { HarnessHomeEnvOptions, HarnessHomeLocationOptions };

/** Version written in the config file. */
export const HARNESS_HOME_CONFIG_VERSION = 2;

/** Time a second server waits for the folder record lock before it stops. */
export const HARNESS_HOME_LOCK_WAIT_MS = 30_000;

/** Grace of an empty or unreadable folder lock file before a waiter may claim it as dead. */
export const HARNESS_HOME_EMPTY_LOCK_GRACE_MS = 100;

/** Tokens of the record locks this process holds right now. */
const heldRecordLocks = new Set<string>();

/** Error the record carries when a copy or a start step failed. */
export interface HarnessHomeLastError {
  /** Reason code the screen turns into its text. */
  readonly code: HarnessHomeReason;
  /** Folder or file the reason names. */
  readonly path?: string;
  readonly at: number;
}

/** Roots the choice was checked against, stored with it for the start. */
export interface HarnessHomeChecks {
  readonly allowedRoots: readonly string[];
  readonly workspaces: readonly string[];
  readonly serverRoot: string;
  readonly persistenceRoot: string;
}

/** Stored choice, kept outside the folder itself in the OS config folder. */
export interface HarnessHomeConfig {
  readonly version: number;
  /** Chosen folder (next to use, or the folder in use once active). */
  readonly home?: string;
  /** Folder last activated after a verified copy. */
  readonly active?: string;
  /** Staging folder of a copy in flight; removed by the next start. */
  readonly staging?: string;
  /** Earlier folders of this record, kept as safety copies. */
  readonly history?: readonly string[];
  /** Roots the current choice was checked against. */
  readonly checks?: HarnessHomeChecks;
  /** Reason of the last failed start step, when there was one. */
  readonly lastError?: HarnessHomeLastError;
}

export type { HarnessHomeSource, HarnessHomeState };

/** Test seams and environment overrides of the owner. */
export interface HarnessHomeOptions extends HarnessHomeEnvOptions {
  /** Allowed root folders (defaults to the workspace registry's or cwd/home/tmp). */
  readonly allowedRoots?: readonly string[];
  /** Registered workspace roots (defaults to the workspace registry's list). */
  readonly workspaces?: readonly string[];
  /** Root folder of the server (defaults to the runtime context or cwd). */
  readonly serverRoot?: string;
  /** Persistence root folder (defaults to the runtime context or `./.harness/data`). */
  readonly persistenceRoot?: string;
  /** Bounded wait for the record lock, in ms (defaults to {@link HARNESS_HOME_LOCK_WAIT_MS}). */
  readonly lockWaitMs?: number;
  /** Called right before the staging folder is renamed into place (tests). */
  readonly beforeCommit?: () => void | Promise<void>;
  /** Called after the switch and before the final record write (tests). */
  readonly afterSwitch?: () => void | Promise<void>;
  /** Called after each copied entry (tests and diagnostics). */
  readonly onProgress?: (entry: string) => void;
  /** Warning sink (defaults to a no-op). */
  readonly warn?: (message: string) => void;
  /**
   * Whether to ask `harness-workspace-registry` for allowed roots and
   * workspaces. The start skips it: the service graph is not booted yet and
   * resolving it would boot an adapter before persistence. A choice stores its
   * checks, and the start reuses them.
   */
  readonly useRegistry?: boolean;
}

interface RegistryLike {
  list(...args: unknown[]): Promise<Array<{ path?: string }>>;
  allowedRootPaths?(): Promise<string[]>;
}

/** Context the booted server gives the owner for choices made at runtime. */
export interface HarnessHomeRuntimeContext {
  readonly serverRoot?: string;
  readonly persistenceRoot?: string;
}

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

/** Result of reading `home.json`: absent, valid, or unusable with the reason. */
export type HarnessHomeRecordRead =
  | { readonly state: "absent" }
  | { readonly state: "ok"; readonly config: HarnessHomeConfig }
  | { readonly state: "invalid"; readonly file: string; readonly problem: string };

function envOf(options?: HarnessHomeOptions): NodeJS.ProcessEnv {
  return options?.env ?? process.env;
}

function homeOf(options?: HarnessHomeOptions): string {
  if (options?.homeDir) return options.homeDir;
  const fromEnv = envOf(options).HOME?.trim();
  return fromEnv || homedir();
}

function platformOf(options?: HarnessHomeOptions): NodeJS.Platform {
  return options?.platform ?? process.platform;
}

function absolute(value: string, home: string): string {
  const expanded = expandHarnessHomePath(value.trim(), home);
  return isAbsolute(expanded) ? resolve(expanded) : resolve(expanded);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorCode(error: unknown): string {
  return (error as NodeJS.ErrnoException | undefined)?.code ?? "";
}

/** Canonical absolute path: the real path of the existing part plus the missing tail. */
async function canonicalize(path: string): Promise<string> {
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
function canonicalizeSync(path: string): string {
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

function uniquePaths(values: readonly string[]): string[] {
  const out: string[] = [];
  for (const value of values) if (value && !out.includes(value)) out.push(value);
  return out;
}

function recordError(file: string, problem: string): HarnessHomeError {
  return new HarnessHomeError(
    "HARNESS_HOME_RECORD_INVALID",
    `The harness folder record "${file}" cannot be read (${problem}). ` +
      "Restore or mount that file, or start the harness with HARNESS__HOME set to the folder to use."
  );
}

function unknownActiveError(
  file: string,
  folder: string
): HarnessHomeError {
  return new HarnessHomeError(
    "HARNESS_HOME_RECORD_INVALID",
    `The harness folder record "${file}" names "${folder}" as the folder in use, which is not an earlier folder of this record. ` +
      "Restore the record or mount that folder, or start the harness with HARNESS__HOME set to the folder to use."
  );
}

function folderMissingError(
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

function parseChecks(value: unknown): HarnessHomeChecks | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("checks is not an object");
  }
  const raw = value as Record<string, unknown>;
  const strings = (input: unknown, name: string): string[] => {
    if (!Array.isArray(input) || input.some((item) => typeof item !== "string" || !item.length)) {
      throw new Error(`checks.${name} is not a list of paths`);
    }
    return input as string[];
  };
  if (typeof raw.serverRoot !== "string" || !raw.serverRoot.trim()) {
    throw new Error("checks.serverRoot is not a path");
  }
  if (typeof raw.persistenceRoot !== "string" || !raw.persistenceRoot.trim()) {
    throw new Error("checks.persistenceRoot is not a path");
  }
  return {
    allowedRoots: strings(raw.allowedRoots, "allowedRoots"),
    workspaces: strings(raw.workspaces, "workspaces"),
    serverRoot: raw.serverRoot,
    persistenceRoot: raw.persistenceRoot,
  };
}

function parseRecord(raw: string): HarnessHomeConfig {
  if (!raw.trim()) throw new Error("the file is empty");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error: unknown) {
    throw new Error(`not valid JSON: ${errorMessage(error)}`, { cause: error });
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("not an object");
  }
  const value = parsed as Record<string, unknown>;
  const version = value.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new Error("the version is missing or invalid");
  }
  if (version > HARNESS_HOME_CONFIG_VERSION) {
    throw new Error(
      `its version ${version} is newer than this harness understands (${HARNESS_HOME_CONFIG_VERSION})`
    );
  }
  const optionalPath = (key: string): string | undefined => {
    const entry = value[key];
    if (entry === undefined) return undefined;
    if (typeof entry !== "string" || !entry.trim()) {
      throw new Error(`${key} is not a path`);
    }
    return entry.trim();
  };
  const home = optionalPath("home");
  const active = optionalPath("active");
  const staging = optionalPath("staging");
  const historyRaw = value.history;
  let history: string[] | undefined;
  if (historyRaw !== undefined) {
    if (!Array.isArray(historyRaw) || historyRaw.some((item) => typeof item !== "string" || !(item as string).trim())) {
      throw new Error("history is not a list of paths");
    }
    history = (historyRaw as string[]).map((item) => item.trim());
  }
  const checks = parseChecks(value.checks);
  let lastError: HarnessHomeLastError | undefined;
  if (value.lastError !== undefined) {
    const rawError = value.lastError;
    if (!rawError || typeof rawError !== "object" || Array.isArray(rawError)) {
      throw new Error("lastError is not an object");
    }
    const entry = rawError as Record<string, unknown>;
    if (typeof entry.code === "string" && entry.code.trim()) {
      lastError = {
        code: entry.code as HarnessHomeReason,
        ...(typeof entry.path === "string" && entry.path.trim()
          ? { path: entry.path }
          : {}),
        at: Number.isFinite(Number(entry.at)) ? Number(entry.at) : 0,
      };
    } else if (typeof entry.message === "string") {
      // Version 1 kept the raw message; keep only the stable code.
      lastError = {
        code: "HARNESS_HOME_COPY_FAILED",
        ...(home ? { path: home } : {}),
        at: Number.isFinite(Number(entry.at)) ? Number(entry.at) : 0,
      };
    } else {
      throw new Error("lastError carries neither a code nor a message");
    }
  }
  return {
    version,
    ...(home ? { home } : {}),
    ...(active ? { active } : {}),
    ...(staging ? { staging } : {}),
    ...(history ? { history } : {}),
    ...(checks ? { checks } : {}),
    ...(lastError ? { lastError } : {}),
  };
}

/**
 * @description Read the record file, telling "no file" from "cannot use it"
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<HarnessHomeRecordRead>} absent, valid, or invalid with its problem.
 * @function readHarnessHomeRecord
 * @category Home
 */
export async function readHarnessHomeRecord(
  options?: HarnessHomeOptions
): Promise<HarnessHomeRecordRead> {
  const file = harnessHomeConfigFile(options);
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (error: unknown) {
    if (errorCode(error) === "ENOENT") return { state: "absent" };
    return { state: "invalid", file, problem: `cannot read it: ${errorMessage(error)}` };
  }
  try {
    return { state: "ok", config: parseRecord(raw) };
  } catch (error: unknown) {
    return { state: "invalid", file, problem: errorMessage(error) };
  }
}

/**
 * @description Read the stored choice, `undefined` when absent or unusable
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<HarnessHomeConfig | undefined>} the stored choice or `undefined`.
 * @function readHarnessHomeConfig
 * @category Home
 */
export async function readHarnessHomeConfig(
  options?: HarnessHomeOptions
): Promise<HarnessHomeConfig | undefined> {
  const result = await readHarnessHomeRecord(options);
  if (result.state === "ok") return result.config;
  if (result.state === "invalid") {
    options?.warn?.(
      `Ignored an invalid harness home choice at "${result.file}": ${result.problem}`
    );
  }
  return undefined;
}

/**
 * @description Store the choice atomically in the config file
 * @summary Writes a temporary file with mode `0600` inside a folder created
 * `0700` and renames it over the config file, so a reader never sees half a
 * record.
 * @param {HarnessHomeConfig} config - the record to store.
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<void>} resolves after the rename.
 * @function writeHarnessHomeConfig
 * @category Home
 */
export async function writeHarnessHomeConfig(
  config: HarnessHomeConfig,
  options?: HarnessHomeOptions
): Promise<void> {
  const file = harnessHomeConfigFile(options);
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
  await writeFile(temporary, `${JSON.stringify(config, null, 2)}\n`, {
    mode: 0o600,
  });
  await chmod(temporary, 0o600);
  await rename(temporary, file);
}

/** Run `work` while holding the exclusive lock beside the record file. */
async function withRecordLock<T>(
  options: HarnessHomeOptions | undefined,
  work: () => Promise<T>
): Promise<T> {
  const file = harnessHomeConfigFile(options);
  const lockPath = `${file}.lock`;
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const owner = await newLockOwner();
  const waitMs = options?.lockWaitMs ?? HARNESS_HOME_LOCK_WAIT_MS;
  const deadline = Date.now() + waitMs;
  // A lock whose owner is dead, a leftover of this process that is not held
  // here, or an empty/unreadable record older than a short grace may be
  // claimed and removed under the exclusive `.claim` lock.
  const staleRecordLock = async (found: FoundLock): Promise<boolean> => {
    if (!found.owner) {
      return (
        Date.now() - found.mtimeMs >= HARNESS_HOME_EMPTY_LOCK_GRACE_MS
      );
    }
    const current = found.owner;
    if (current.pid === process.pid && !heldRecordLocks.has(current.token)) {
      return true;
    }
    const state = await ownerState(current);
    if (state === "dead") return true;
    return (
      state === "unknown" &&
      (await endedBeforeReboot(current, dirname(lockPath)))
    );
  };
  for (;;) {
    let token: string | undefined;
    try {
      token = await createLockFile(lockPath, owner);
    } catch (error: unknown) {
      throw new HarnessHomeError(
        "HARNESS_HOME_COPY_FAILED",
        `Could not take the folder record lock "${lockPath}": ${errorMessage(error)}`
      );
    }
    if (token === owner.token) {
      heldRecordLocks.add(owner.token);
      break;
    }
    const found = await readLockFile(lockPath).catch(() => undefined);
    if (found && (await staleRecordLock(found))) {
      await removeDeadLockByClaim(lockPath, staleRecordLock);
      continue;
    }
    if (Date.now() >= deadline) {
      const current = found?.owner;
      const holder = current
        ? ` (held by process ${current.pid} on host "${current.host}")`
        : "";
      throw new HarnessHomeError(
        "HARNESS_HOME_LOCK_TIMEOUT",
        `Another harness server kept the folder record lock "${lockPath}" busy${holder}. ` +
          "Wait for that server to finish, or remove the lock file only when no harness server is running."
      );
    }
    await delay(LOCK_RETRY_MS);
  }
  return work().finally(async () => {
    heldRecordLocks.delete(owner.token);
    await removeOwnLockFile(lockPath, owner.token, "Folder record lock");
  });
}

/** One running server using a folder of the harness home. */
export interface HarnessHomeLease {
  readonly home: string;
  release(): Promise<void>;
}

interface LeaseEntry {
  readonly home: string;
  readonly owner: LockOwner;
}

function leasesDirectory(options?: HarnessHomeOptions): string {
  return join(harnessHomeConfigDir(options), "home.leases");
}

/**
 * @description Announce that this server is using a folder
 * @summary A lease file in the config folder, the same idea as the scheduler
 * lease. A change of folder is not applied while another live server holds a
 * lease on a different folder.
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<HarnessHomeLease>} the lease; release it when the server closes.
 * @function claimHarnessHome
 * @category Home
 */
export async function claimHarnessHome(
  options?: HarnessHomeOptions
): Promise<HarnessHomeLease> {
  const directory = leasesDirectory(options);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const owner = await newLockOwner();
  const home = resolveHarnessHome();
  const file = join(directory, `${owner.token}.json`);
  await writeFile(file, JSON.stringify({ ...owner, home }), { mode: 0o600 });
  return {
    home,
    async release(): Promise<void> {
      await unlink(file).catch(() => undefined);
    },
  };
}

/** Live leases on folders; dead ones are removed. */
async function liveLeases(
  options?: HarnessHomeOptions
): Promise<LeaseEntry[]> {
  const directory = leasesDirectory(options);
  let names: string[];
  try {
    names = await readdir(directory);
  } catch {
    return [];
  }
  const live: LeaseEntry[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const file = join(directory, name);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch {
      continue;
    }
    const owner = parseLockOwner(text);
    if (!owner) continue;
    let home: string | undefined;
    try {
      const parsed = JSON.parse(text) as { home?: unknown };
      home = typeof parsed.home === "string" ? parsed.home : undefined;
    } catch {
      continue;
    }
    const state = await ownerState(owner);
    const dead =
      state === "dead" ||
      (state === "unknown" &&
        (await endedBeforeReboot(owner, directory)));
    if (dead) {
      await unlink(file).catch(() => undefined);
      continue;
    }
    if (home) live.push({ home: await canonicalize(home), owner });
  }
  return live;
}

/** Normalized context of one validation. */
export interface HarnessHomeValidationContext extends HarnessHomeChecks {
  readonly active: string;
  readonly defaultHome: string;
  readonly configDir: string;
  readonly history: readonly string[];
}

/**
 * @description Validate a candidate folder with the one rule set of choice and start
 * @summary Checks the candidate is not a protected location, not nested with
 * the folder in use, the default, the config folder or an earlier folder of
 * the record, is inside the allowed roots, and does not touch a workspace, the
 * server root or the persistence root. In choice mode it must also be new,
 * empty, or an earlier folder named by the record. Returns the canonical path.
 * @param {string} candidateInput - absolute candidate folder path.
 * @param {HarnessHomeValidationContext} context - roots and homes to check against.
 * @param {"choice"|"active"} [mode] - choice checks emptiness; active checks an existing folder.
 * @return {Promise<string>} the canonical candidate path.
 * @function validateHarnessHomeTarget
 * @category Home
 */
export async function validateHarnessHomeTarget(
  candidateInput: string,
  context: HarnessHomeValidationContext,
  mode: "choice" | "active" = "choice"
): Promise<string> {
  const candidate = await canonicalize(candidateInput);
  const earlier = context.history.includes(candidate);
  if (
    isFilesystemRoot(candidate) ||
    candidate.split(sep).filter(Boolean).length < 2
  ) {
    throw new HarnessHomeError(
      "HARNESS_HOME_FORBIDDEN",
      `"${candidate}" is a protected location`
    );
  }
  if (isForbiddenBaseWorkspaceRoot(candidate)) {
    throw new HarnessHomeError(
      "HARNESS_HOME_FORBIDDEN",
      `"${candidate}" is a protected system or secret location`
    );
  }
  const configDir = await canonicalize(context.configDir);
  const defaultHome = await canonicalize(context.defaultHome);
  const active = await canonicalize(context.active);
  const history = await Promise.all(context.history.map((entry) => canonicalize(entry)));
  if (isSameOrInside(configDir, candidate)) {
    throw new HarnessHomeError(
      "HARNESS_HOME_FORBIDDEN",
      `"${candidate}" is inside the config folder of the harness home`
    );
  }
  if (isSameOrInside(candidate, configDir)) {
    throw new HarnessHomeError(
      "HARNESS_HOME_NESTED",
      `"${candidate}" contains the config folder of the harness home`
    );
  }
  for (const place of uniquePaths([defaultHome, active, ...history])) {
    if (place === candidate) {
      if (place === defaultHome || earlier || place === active) continue;
    }
    if (isSameOrInside(place, candidate)) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NESTED",
        `"${candidate}" is inside the folder "${place}"`
      );
    }
    if (isSameOrInside(candidate, place)) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NESTED",
        `"${candidate}" contains the folder "${place}"`
      );
    }
  }
  const allowed = await Promise.all(context.allowedRoots.map((root) => canonicalize(root)));
  if (!allowed.some((root) => isSameOrInside(root, candidate))) {
    throw new HarnessHomeError(
      "HARNESS_HOME_NOT_ALLOWED",
      `"${candidate}" is outside the allowed folders`
    );
  }
  const blocked = uniquePaths([
    ...context.workspaces,
    context.serverRoot,
    context.persistenceRoot,
  ]);
  for (const folder of blocked) {
    if (!folder) continue;
    const canonicalFolder = await canonicalize(folder);
    if (isSameOrInside(canonicalFolder, candidate)) {
      throw new HarnessHomeError(
        "HARNESS_HOME_INSIDE_WORKSPACE",
        `"${candidate}" is inside the workspace or server folder "${canonicalFolder}"`
      );
    }
    if (isSameOrInside(candidate, canonicalFolder)) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NESTED",
        `"${candidate}" contains the workspace or server folder "${canonicalFolder}"`
      );
    }
  }
  if (mode === "choice") {
    let info;
    try {
      info = await stat(candidate);
    } catch (error: unknown) {
      if (errorCode(error) === "ENOENT") return candidate;
      throw new HarnessHomeError(
        "HARNESS_HOME_COPY_FAILED",
        `Could not read "${candidate}": ${errorMessage(error)}`
      );
    }
    if (!info.isDirectory()) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NOT_EMPTY",
        `"${candidate}" is not a folder; choose a new or empty folder`
      );
    }
    const entries = await readdir(candidate);
    if (entries.length > 0 && !earlier) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NOT_EMPTY",
        `"${candidate}" is not empty; choose a new or empty folder`
      );
    }
  }
  return candidate;
}

function registry(options?: HarnessHomeOptions): RegistryLike | undefined {
  if (options?.useRegistry === false) return undefined;
  try {
    return Service.get("harness-workspace-registry") as unknown as RegistryLike;
  } catch {
    return undefined;
  }
}

function defaultChecks(options?: HarnessHomeOptions): HarnessHomeChecks {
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

async function checksOf(options?: HarnessHomeOptions): Promise<HarnessHomeChecks> {
  let allowedRoots: string[];
  if (options?.allowedRoots) {
    allowedRoots = await Promise.all(
      options.allowedRoots.map((root) =>
        canonicalize(absolute(root, homeOf(options)))
      )
    );
  } else {
    const service = registry(options);
    if (service && typeof service.allowedRootPaths === "function") {
      try {
        allowedRoots = await Promise.all(
          (await service.allowedRootPaths()).map((root) => canonicalize(root))
        );
      } catch {
        allowedRoots = await fallbackAllowedRoots(options);
      }
    } else {
      allowedRoots = await fallbackAllowedRoots(options);
    }
  }
  let workspaces: string[];
  if (options?.workspaces) {
    workspaces = await Promise.all(options.workspaces.map((root) => canonicalize(root)));
  } else {
    const service = registry(options);
    if (service) {
      try {
        workspaces = await Promise.all(
          (await service.list())
            .map((view) => view?.path)
            .filter((path): path is string => typeof path === "string" && path.length > 0)
            .map((path) => canonicalize(path))
        );
      } catch {
        workspaces = [];
      }
    } else {
      workspaces = [];
    }
  }
  const fallback = defaultChecks(options);
  return {
    allowedRoots: uniquePaths(allowedRoots),
    workspaces: uniquePaths(workspaces),
    serverRoot: await canonicalize(fallback.serverRoot),
    persistenceRoot: await canonicalize(fallback.persistenceRoot),
  };
}

async function fallbackAllowedRoots(
  options?: HarnessHomeOptions
): Promise<string[]> {
  const candidates = [process.cwd(), homeOf(options), tmpdir()];
  const roots: string[] = [];
  for (const root of candidates) {
    const real = await canonicalize(root);
    if (!isFilesystemRoot(real) && !roots.includes(real)) roots.push(real);
  }
  return roots;
}

interface TreeEntry {
  readonly path: string;
  readonly type: "file" | "directory" | "symlink";
  readonly mode: number;
  readonly size?: number;
  readonly sha256?: string;
  readonly link?: string;
}

interface CopyRun {
  readonly sourceRoot: string;
  readonly targetRoot: string;
  readonly options?: HarnessHomeOptions;
  warnedSpecial: boolean;
}

function skipSpecial(run: CopyRun, path: string): void {
  if (run.warnedSpecial) return;
  run.warnedSpecial = true;
  run.options?.warn?.(
    `Skipping special entry "${path}" (socket, FIFO or device); it has no content to copy`
  );
}

async function sha256Of(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer);
  }
  return hash.digest("hex");
}

/** Link target after the move: links into the source point into the target. */
function rewrittenLink(
  sourceRoot: string,
  targetRoot: string,
  linkPath: string,
  link: string
): string {
  const resolved = resolve(dirname(linkPath), link);
  if (!isAbsolute(link) || !isSameOrInside(sourceRoot, resolved)) return link;
  const rel = relative(sourceRoot, resolved);
  return rel ? join(targetRoot, rel) : targetRoot;
}

/** Ordered manifest of a folder tree: every entry, with the attributes the copy must keep. */
async function manifest(run: CopyRun, root: string): Promise<TreeEntry[]> {
  const entries: TreeEntry[] = [];
  const walk = async (folder: string, relativePath: string): Promise<void> => {
    const names = (await readdir(folder)).sort();
    for (const name of names) {
      const path = join(folder, name);
      const rel = relativePath ? join(relativePath, name) : name;
      const info = await lstat(path);
      const mode = info.mode & 0o7777;
      if (info.isSymbolicLink()) {
        entries.push({ path: rel, type: "symlink", mode, link: await readlink(path) });
      } else if (info.isDirectory()) {
        entries.push({ path: rel, type: "directory", mode });
        await walk(path, rel);
      } else if (info.isFile()) {
        entries.push({
          path: rel,
          type: "file",
          mode,
          size: info.size,
          sha256: await sha256Of(path),
        });
      } else {
        skipSpecial(run, path);
      }
    }
  };
  await walk(root, "");
  return entries;
}

/** Manifest of the source as the copy must look at the target. */
function expectedManifest(
  entries: TreeEntry[],
  run: CopyRun
): TreeEntry[] {
  return entries.map((entry) =>
    entry.type === "symlink" && entry.link !== undefined
      ? {
          ...entry,
          link: rewrittenLink(
            run.sourceRoot,
            run.targetRoot,
            join(run.sourceRoot, entry.path),
            entry.link
          ),
        }
      : entry
  );
}

async function copyTree(
  run: CopyRun,
  source: string,
  destination: string,
  relativePath: string
): Promise<void> {
  const names = (await readdir(source)).sort();
  for (const name of names) {
    const from = join(source, name);
    const to = join(destination, name);
    const rel = relativePath ? join(relativePath, name) : name;
    const info = await lstat(from);
    run.options?.onProgress?.(rel);
    if (info.isSymbolicLink()) {
      const link = await readlink(from);
      await symlink(
        rewrittenLink(run.sourceRoot, run.targetRoot, from, link),
        to
      );
    } else if (info.isDirectory()) {
      await mkdir(to, { mode: 0o700 });
      await copyTree(run, from, to, rel);
      await chmod(to, info.mode & 0o7777);
    } else if (info.isFile()) {
      await copyFile(from, to, fsConstants.COPYFILE_EXCL);
      await chmod(to, info.mode & 0o7777);
    } else {
      skipSpecial(run, from);
    }
  }
}

function sameManifest(left: TreeEntry[], right: TreeEntry[]): string | undefined {
  const size = Math.max(left.length, right.length);
  for (let index = 0; index < size; index += 1) {
    const a = left[index];
    const b = right[index];
    if (!a || !b || JSON.stringify(a) !== JSON.stringify(b)) {
      return a?.path ?? b?.path ?? `${index}`;
    }
  }
  return undefined;
}

function stagingPathFor(target: string): string {
  return join(
    dirname(target),
    `.${basename(target)}.harness-copy-${process.pid}-${randomBytes(4).toString("hex")}`
  );
}

function isRecordedStaging(staging: string, target: string): boolean {
  const folder = resolve(staging);
  return (
    dirname(folder) === dirname(resolve(target)) &&
    basename(folder).startsWith(`.${basename(resolve(target))}.harness-copy-`)
  );
}

async function existsDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function statKind(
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

/** Copy the source (or an empty folder when the source is missing) into the staging path and verify it. */
async function copyIntoStaging(
  sourcePath: string,
  targetPath: string,
  staging: string,
  options?: HarnessHomeOptions
): Promise<void> {
  const run: CopyRun = {
    sourceRoot: sourcePath,
    targetRoot: targetPath,
    options,
    warnedSpecial: false,
  };
  const sourceKind = await statKind(sourcePath);
  if (sourceKind === "other" || sourceKind === "dangling") {
    throw new HarnessHomeError(
      "HARNESS_HOME_COPY_FAILED",
      sourceKind === "dangling"
        ? `The folder in use "${sourcePath}" is a dangling symbolic link`
        : `The folder in use "${sourcePath}" is not a folder`
    );
  }
  if (sourceKind === "error") {
    throw new HarnessHomeError(
      "HARNESS_HOME_COPY_FAILED",
      `Could not read "${sourcePath}"`
    );
  }
  await mkdir(dirname(targetPath), { recursive: true, mode: 0o700 });
  await mkdir(staging, { mode: 0o700 });
  try {
    let sourceMode = 0o700;
    if (sourceKind === "directory") {
      sourceMode = (await stat(sourcePath)).mode & 0o7777;
      await copyTree(run, sourcePath, staging, "");
    }
    await chmod(staging, sourceMode);
    const sourceEntries =
      sourceKind === "directory" ? await manifest(run, sourcePath) : [];
    const copyEntries = await manifest(run, staging);
    const mismatch = sameManifest(
      expectedManifest(sourceEntries, run),
      copyEntries
    );
    if (mismatch !== undefined) {
      throw new HarnessHomeError(
        "HARNESS_HOME_COPY_FAILED",
        `The copy of "${sourcePath}" did not match at "${mismatch}"`
      );
    }
    await options?.beforeCommit?.();
  } catch (error: unknown) {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    if (error instanceof HarnessHomeError) throw error;
    throw new HarnessHomeError(
      "HARNESS_HOME_COPY_FAILED",
      `Could not copy "${sourcePath}" to "${targetPath}": ${errorMessage(error)}`
    );
  }
}

/** Build the validation context from stored checks and the current homes. */
async function contextFor(
  input: {
    active: string;
    defaultHome: string;
    configDir: string;
    history: readonly string[];
    checks?: HarnessHomeChecks;
  },
  options?: HarnessHomeOptions
): Promise<HarnessHomeValidationContext> {
  const checks = input.checks ?? defaultChecks(options);
  return {
    allowedRoots: checks.allowedRoots,
    workspaces: checks.workspaces,
    serverRoot: checks.serverRoot,
    persistenceRoot: checks.persistenceRoot,
    active: input.active,
    defaultHome: input.defaultHome,
    configDir: input.configDir,
    history: input.history,
  };
}

function markProtectedPlaces(places: readonly string[]): void {
  setHarnessHomeProtectedPlaces(places);
}

function resolveState(
  state: Pick<
    HarnessHomeState,
    | "home"
    | "source"
    | "readOnly"
    | "pending"
    | "restartRequired"
    | "error"
    | "errorPath"
    | "setsAsideEarlier"
  >,
  defaultHome: string
): HarnessHomeState {
  return { ...state, defaultHome };
}

/**
 * @description Read the state of the global folder without side effects
 * @summary `home` is the folder in use (resolved at start when known, never
 * only computed from the file); `pending` is the chosen folder when it differs;
 * `error` is a reason code and `errorPath` the file or folder it names.
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<HarnessHomeState>} the state answered by `GET /harness-home`.
 * @function harnessHomeState
 * @category Home
 */
export async function harnessHomeState(
  options?: HarnessHomeOptions
): Promise<HarnessHomeState> {
  const homeDir = homeOf(options);
  const defaultHome = await canonicalize(defaultHarnessHome(options));
  const iface = harnessHomeEnv(options);
  if (iface) {
    return resolveState(
      {
        home: await canonicalize(iface),
        source: "env",
        readOnly: true,
        pending: null,
        restartRequired: false,
        error: null,
        errorPath: null,
        setsAsideEarlier: false,
      },
      defaultHome
    );
  }
  const record = await readHarnessHomeRecord(options);
  if (record.state === "invalid") {
    const inUse = currentResolvedHarnessHome() ?? defaultHome;
    return resolveState(
      {
        home: inUse,
        source: inUse === defaultHome ? "default" : "choice",
        readOnly: false,
        pending: null,
        restartRequired: false,
        error: "HARNESS_HOME_RECORD_INVALID",
        errorPath: record.file,
        setsAsideEarlier: false,
      },
      defaultHome
    );
  }
  const config = record.state === "ok" ? record.config : undefined;
  const recordedActive = config?.active
    ? await canonicalize(absolute(config.active, homeDir))
    : undefined;
  const active = recordedActive ?? defaultHome;
  const desired = config?.home
    ? await canonicalize(absolute(config.home, homeDir))
    : active;
  const resolved = currentResolvedHarnessHome();
  const inUse = resolved ?? active;
  const pending =
    desired && resolve(desired) !== resolve(inUse) ? desired : null;
  const history = await Promise.all(
    (config?.history ?? []).map((entry) =>
      canonicalize(absolute(entry, homeDir))
    )
  );
  const source: HarnessHomeSource =
    resolve(inUse) === resolve(defaultHome) ? "default" : "choice";
  return resolveState(
    {
      home: inUse,
      source,
      readOnly: false,
      pending,
      restartRequired: pending !== null,
      error: config?.lastError?.code ?? null,
      errorPath: config?.lastError?.path ?? null,
      setsAsideEarlier:
        pending !== null &&
        history.includes(await canonicalize(pending)),
    },
    defaultHome
  );
}

/** Write the record, comparing its active folder when a failure wants to overwrite it. */
async function recordFailure(
  options: HarnessHomeOptions | undefined,
  next: HarnessHomeConfig,
  expectedActive: string,
  file: string
): Promise<void> {
  const current = await readHarnessHomeRecord(options);
  if (current.state === "ok" && current.config.active) {
    const currentActive = await canonicalize(
      absolute(current.config.active, homeOf(options))
    );
    if (currentActive !== expectedActive) {
      options?.warn?.(
        `Kept the newer folder record at "${file}" instead of writing an older failure state`
      );
      return;
    }
  }
  await writeHarnessHomeConfig(next, options).catch((error: unknown) => {
    options?.warn?.(
      `Could not record the folder failure at "${file}": ${errorMessage(error)}`
    );
  });
}

/**
 * @description Read the folder in use from the record, without copying or writing
 * @summary For read-only callers such as `harness config`: `HARNESS__HOME`
 * wins; else the record is read and validated like the start does (record
 * shape and version, recorded folder present, known active folder) and its
 * active folder is answered; else the default. Nothing is created, copied or
 * written, and the process-wide resolved folder is not changed.
 * @param {HarnessHomeEnvOptions} [options] - environment overrides.
 * @return {string} the absolute folder in use.
 * @function resolveHarnessHomeForRead
 * @category Home
 */
export function resolveHarnessHomeForRead(
  options?: HarnessHomeEnvOptions
): string {
  const iface = harnessHomeEnv(options);
  if (iface) return canonicalizeSync(iface);
  const homeDir = homeOf(options);
  const defaultHome = defaultHarnessHome(options);
  const file = harnessHomeConfigFile(options);
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch (error: unknown) {
    if (errorCode(error) === "ENOENT") return resolve(defaultHome);
    throw recordError(file, `cannot read it: ${errorMessage(error)}`);
  }
  let config: HarnessHomeConfig;
  try {
    config = parseRecord(raw);
  } catch (error: unknown) {
    throw recordError(file, errorMessage(error));
  }
  const defaultCanonical = canonicalizeSync(defaultHome);
  const active = config.active
    ? canonicalizeSync(absolute(config.active, homeDir))
    : defaultCanonical;
  const history = uniquePaths(
    (config.history ?? []).map((entry) =>
      canonicalizeSync(absolute(entry, homeDir))
    )
  );
  if (
    config.version === 1 &&
    active !== defaultCanonical &&
    !history.includes(active)
  ) {
    history.push(active);
  }
  if (active !== defaultCanonical) {
    if (!history.includes(active)) throw unknownActiveError(file, active);
    let kind: "missing" | "directory" | "other" | "error";
    try {
      kind = statSync(active).isDirectory() ? "directory" : "other";
    } catch (error: unknown) {
      kind = errorCode(error) === "ENOENT" ? "missing" : "error";
    }
    if (kind === "missing" || kind === "error") {
      throw folderMissingError(active, "is missing");
    }
    if (kind === "other") throw folderMissingError(active, "is not a folder");
  }
  return active;
}

/** Check that the active folder exists (only the default may be missing). */
async function assertActiveFolderExists(
  active: string,
  defaultCanonical: string
): Promise<void> {
  const kind = await statKind(active);
  if (kind === "dangling") {
    throw folderMissingError(active, "is a dangling symbolic link");
  }
  if (kind === "missing" && active !== defaultCanonical) {
    throw folderMissingError(active, "is missing");
  }
  if (kind === "error") {
    throw new HarnessHomeError(
      "HARNESS_HOME_FOLDER_MISSING",
      `The harness folder "${active}" cannot be read. ` +
        "Mount or restore that folder, or start the harness with HARNESS__HOME set to the folder to use."
    );
  }
  if (kind === "other") {
    throw folderMissingError(active, "is not a folder");
  }
}

interface ActiveFolderChecks {
  readonly file: string;
  readonly defaultCanonical: string;
  readonly history: readonly string[];
  readonly context: HarnessHomeValidationContext;
}

/** One function for every path that ends in using a folder: all checks. */
async function assertUsableFolder(
  folder: string,
  checks: ActiveFolderChecks
): Promise<void> {
  if (folder !== checks.defaultCanonical && !checks.history.includes(folder)) {
    throw unknownActiveError(checks.file, folder);
  }
  if (folder !== checks.defaultCanonical) {
    await validateHarnessHomeTarget(folder, checks.context, "active");
  }
}

interface RecordLayout {
  readonly defaultCanonical: string;
  readonly configDirCanonical: string;
  readonly active: string;
  readonly desired: string;
  readonly history: string[];
  readonly checks: HarnessHomeChecks;
}

async function layoutOfRecord(
  config: HarnessHomeConfig | undefined,
  options: HarnessHomeOptions | undefined,
  homeDir: string,
  defaultHome: string
): Promise<RecordLayout> {
  const defaultCanonical = await canonicalize(defaultHome);
  const configDirCanonical = await canonicalize(harnessHomeConfigDir(options));
  const activeRaw = config?.active
    ? absolute(config.active, homeDir)
    : defaultHome;
  const desiredRaw = config?.home ? absolute(config.home, homeDir) : activeRaw;
  const active = await canonicalize(activeRaw);
  const desired = await canonicalize(desiredRaw);
  const history = uniquePaths(
    await Promise.all(
      (config?.history ?? []).map((entry) =>
        canonicalize(absolute(entry, homeDir))
      )
    )
  );
  // Version 1 records had no history: their recorded active folder is one
  // this record knows.
  if (
    config?.version === 1 &&
    active !== defaultCanonical &&
    !history.includes(active)
  ) {
    history.push(active);
  }
  return {
    defaultCanonical,
    configDirCanonical,
    active,
    desired,
    history,
    checks: config?.checks ?? defaultChecks(options),
  };
}

/**
 * @description Resolve and apply the global folder at server start
 * @summary Under one exclusive lock beside `home.json`: environment wins (the
 * folder is created when missing and stops only when it cannot be created or
 * is not a folder), else the record is read again; an absent record is the
 * normal first run; an unusable record or a missing recorded folder stops the
 * start with a clear error naming the file or folder and the two ways out.
 * A steady-state record is read without a lock and works with a read-only
 * config folder. A pending choice is validated with the rules stored at the
 * choice, checked against live server leases, copied and verified into a
 * staging folder whose path is written in the record, recorded ready, and
 * switched. Every path that ends in using a folder runs the same guards
 * (history, default or active, and the target guards). Only then is the new
 * folder used. A copy failure keeps the old folder in use and records the
 * reason code. An earlier folder named by the record may be chosen again: its
 * old content is renamed beside it as `<folder>.previous-<date>` first.
 * @param {HarnessHomeOptions} [options] - test seams and environment overrides.
 * @return {Promise<HarnessHomeState>} the state after the resolution.
 * @function resolveHarnessHomeAtStart
 * @category Home
 */
export async function resolveHarnessHomeAtStart(
  options?: HarnessHomeOptions
): Promise<HarnessHomeState> {
  const homeDir = homeOf(options);
  const file = harnessHomeConfigFile(options);
  const defaultHome = defaultHarnessHome(options);
  const configDir = harnessHomeConfigDir(options);
  const iface = harnessHomeEnv(options);
  if (iface) {
    let kind = await statKind(iface);
    if (kind === "dangling") {
      throw folderMissingError(iface, "is a dangling symbolic link", true);
    }
    if (kind === "other") {
      throw folderMissingError(iface, "is not a folder", true);
    }
    if (kind !== "directory") {
      try {
        await mkdir(iface, { recursive: true, mode: 0o700 });
        kind = await statKind(iface);
      } catch (error: unknown) {
        throw new HarnessHomeError(
          "HARNESS_HOME_FOLDER_MISSING",
          `HARNESS__HOME points to "${iface}", which cannot be created: ${errorMessage(error)}. ` +
            "Choose a folder that can be created and written for HARNESS__HOME, or unset it to use the stored folder."
        );
      }
    }
    if (kind === "dangling") {
      throw folderMissingError(iface, "is a dangling symbolic link", true);
    }
    if (kind === "other") {
      throw folderMissingError(iface, "is not a folder", true);
    }
    if (kind !== "directory") {
      throw new HarnessHomeError(
        "HARNESS_HOME_FOLDER_MISSING",
        `HARNESS__HOME points to "${iface}", which cannot be read. ` +
          "Choose a readable folder for HARNESS__HOME, or unset it to use the stored folder."
      );
    }
    const record = await readHarnessHomeRecord(options);
    const history =
      record.state === "ok" ? record.config.history ?? [] : [];
    const resolvedIface = await canonicalize(iface);
    const defaultCanonical = await canonicalize(defaultHome);
    const configDirCanonical = await canonicalize(configDir);
    markProtectedPlaces([
      defaultCanonical,
      configDirCanonical,
      resolvedIface,
      ...(await Promise.all(
        history.map((entry) =>
          canonicalize(absolute(entry, homeDir))
        )
      )),
    ]);
    setResolvedHarnessHome(resolvedIface);
    return harnessHomeState(options);
  }

  // No record is the normal first run: nothing to copy, nothing to write, no
  // lock beside a record that does not exist yet.
  const preflight = await readHarnessHomeRecord(options);
  if (preflight.state === "invalid") {
    throw recordError(preflight.file, preflight.problem);
  }
  if (preflight.state === "absent") {
    const defaultKind = await statKind(defaultHome);
    if (defaultKind === "dangling") {
      throw folderMissingError(defaultHome, "is a dangling symbolic link");
    }
    if (defaultKind === "other") {
      throw folderMissingError(defaultHome, "is not a folder");
    }
    const defaultCanonical = await canonicalize(defaultHome);
    const configDirCanonical = await canonicalize(configDir);
    markProtectedPlaces([defaultCanonical, configDirCanonical]);
    setResolvedHarnessHome(defaultCanonical);
    return harnessHomeState(options);
  }

  // A steady-state record has nothing to write: read it without a lock, so a
  // read-only config folder does not stop the start.
  const preflightLayout = await layoutOfRecord(
    preflight.config,
    options,
    homeDir,
    defaultHome
  );
  const steady =
    preflight.config.version === HARNESS_HOME_CONFIG_VERSION &&
    typeof preflight.config.home === "string" &&
    typeof preflight.config.active === "string" &&
    preflightLayout.active === preflightLayout.desired &&
    !preflight.config.staging &&
    !preflight.config.lastError;
  if (steady) {
    await assertActiveFolderExists(
      preflightLayout.active,
      preflightLayout.defaultCanonical
    );
    const context = await contextFor(
      {
        active: preflightLayout.active,
        defaultHome: preflightLayout.defaultCanonical,
        configDir: preflightLayout.configDirCanonical,
        history: preflightLayout.history,
        checks: preflight.config.checks,
      },
      options
    );
    await assertUsableFolder(preflightLayout.active, {
      file,
      defaultCanonical: preflightLayout.defaultCanonical,
      history: preflightLayout.history,
      context,
    });
    markProtectedPlaces([
      preflightLayout.defaultCanonical,
      preflightLayout.configDirCanonical,
      preflightLayout.active,
      preflightLayout.desired,
      ...preflightLayout.history,
    ]);
    setResolvedHarnessHome(preflightLayout.active);
    return harnessHomeState(options);
  }

  return withRecordLock(options, async () => {
    const recordRead = await readHarnessHomeRecord(options);
    if (recordRead.state === "invalid") {
      throw recordError(recordRead.file, recordRead.problem);
    }
    const config = recordRead.state === "ok" ? recordRead.config : undefined;
    if (config && config.version > HARNESS_HOME_CONFIG_VERSION) {
      throw recordError(file, "the record has a newer version");
    }
    const layout = await layoutOfRecord(config, options, homeDir, defaultHome);
    const defaultCanonical = layout.defaultCanonical;
    const configDirCanonical = layout.configDirCanonical;
    const active = layout.active;
    const desired = layout.desired;
    let history = layout.history;
    const checks = layout.checks;
    const placeList = (extra: readonly string[] = []): string[] =>
      uniquePaths([
        defaultCanonical,
        configDirCanonical,
        active,
        desired,
        ...history,
        ...extra,
      ]);
    markProtectedPlaces(placeList());

    await assertActiveFolderExists(active, defaultCanonical);
    const context = await contextFor(
      {
        active,
        defaultHome: defaultCanonical,
        configDir: configDirCanonical,
        history,
        checks: config?.checks,
      },
      options
    );
    const checksFor = (list: readonly string[], ctx: HarnessHomeValidationContext) => ({
      file,
      defaultCanonical,
      history: list,
      context: ctx,
    });
    const finishOn = async (
      folder: string,
      places: readonly string[]
    ): Promise<HarnessHomeState> => {
      markProtectedPlaces(places);
      setResolvedHarnessHome(folder);
      return harnessHomeState(options);
    };
    const clearRecordedStaging = async (
      target: string,
      staging: string
    ): Promise<void> => {
      if (isRecordedStaging(staging, target)) {
        await rm(resolve(staging), {
          recursive: true,
          force: true,
        }).catch(() => undefined);
      } else {
        options?.warn?.(
          `Ignored a recorded staging folder that is not a staging folder of "${target}": ${staging}`
        );
      }
    };

    const finalRecord = (
      nextHome: string,
      nextActive: string,
      extra: Partial<HarnessHomeConfig> = {}
    ): HarnessHomeConfig => ({
      version: HARNESS_HOME_CONFIG_VERSION,
      home: nextHome,
      active: nextActive,
      ...(history.length ? { history } : {}),
      checks,
      ...extra,
    });

    // A start stopped after the ready record and before (or after) the rename:
    // finish the switch or clean the staging folder of that record. The folder
    // passes the same guards before anything is renamed or removed.
    if (
      config &&
      config.staging &&
      active === desired &&
      config.home &&
      (await canonicalize(absolute(config.home, homeDir))) === desired
    ) {
      await assertUsableFolder(desired, checksFor(history, context));
      if (isRecordedStaging(config.staging, desired)) {
        const staging = resolve(config.staging);
        if (!(await existsDirectory(desired)) && (await existsDirectory(staging))) {
          await mkdir(dirname(desired), { recursive: true, mode: 0o700 });
          await rename(staging, desired);
        } else if (await existsDirectory(staging)) {
          await rm(staging, { recursive: true, force: true }).catch(() => undefined);
        }
      }
      if (!(await existsDirectory(desired))) {
        throw folderMissingError(desired, "is missing");
      }
      history = uniquePaths([...history, desired]);
      if (config.staging || config.version !== HARNESS_HOME_CONFIG_VERSION || config.lastError) {
        await writeHarnessHomeConfig(finalRecord(desired, desired), options).catch(
          (error: unknown) =>
            options?.warn?.(
              `Could not finish the folder record at "${file}": ${errorMessage(error)}`
            )
        );
      }
      return finishOn(desired, placeList());
    }

    if (active === desired) {
      await assertUsableFolder(active, checksFor(history, context));
      let stagingCleared = false;
      if (config?.staging) {
        await clearRecordedStaging(desired, config.staging);
        stagingCleared = true;
      }
      // The stored active folder is kept; only bookkeeping fields are cleaned.
      if (
        config &&
        (config.version !== HARNESS_HOME_CONFIG_VERSION ||
          config.home !== desired ||
          stagingCleared ||
          config.lastError)
      ) {
        await writeHarnessHomeConfig(finalRecord(desired, active), options).catch(
          (error: unknown) =>
            options?.warn?.(
              `Could not clean the folder record at "${file}": ${errorMessage(error)}`
            )
        );
      }
      return finishOn(active, placeList());
    }

    // Migration to a new desired folder.
    await assertUsableFolder(active, checksFor(history, context));
    history = uniquePaths([...history, active]);
    let stagingCleared = false;
    const fail = async (
      reason: HarnessHomeReason,
      path: string,
      expectedActive: string = active
    ): Promise<HarnessHomeState> => {
      const next: HarnessHomeConfig = {
        version: HARNESS_HOME_CONFIG_VERSION,
        home: desired,
        active,
        ...(history.length ? { history } : {}),
        checks,
        ...(config?.staging && !stagingCleared
          ? { staging: config.staging }
          : {}),
        lastError: { code: reason, path, at: Date.now() },
      };
      await recordFailure(options, next, expectedActive, file);
      markProtectedPlaces(placeList());
      setResolvedHarnessHome(active);
      return harnessHomeState(options);
    };

    // Only a live server using the folder being left blocks the switch.
    const leases = await liveLeases(options);
    if (leases.some((lease) => lease.home === active)) {
      return fail("HARNESS_HOME_IN_USE", active);
    }

    // An earlier folder named by the record may be chosen again; its content
    // is set aside beside it first, never deleted.
    let setAside: string | undefined;
    if (history.includes(desired) && (await existsDirectory(desired))) {
      const stamp = new Date()
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d+Z$/, "Z");
      let candidate = `${desired}.previous-${stamp}`;
      let counter = 2;
      while (existsSync(candidate)) {
        candidate = `${desired}.previous-${stamp}-${counter}`;
        counter += 1;
      }
      setAside = candidate;
      history = uniquePaths([...history, setAside]);
    }

    let staging: string | undefined;
    let readyRecord = false;
    try {
      await validateHarnessHomeTarget(desired, context, "choice");
      if (config?.staging) {
        await clearRecordedStaging(desired, config.staging);
        stagingCleared = true;
      }

      staging = stagingPathFor(desired);
      // The staging path is in the record before the copy starts, so a killed
      // start leaves it for the next one to remove.
      try {
        await writeHarnessHomeConfig(
          {
            version: HARNESS_HOME_CONFIG_VERSION,
            home: desired,
            active,
            staging,
            ...(history.length ? { history } : {}),
            checks,
          },
          options
        );
      } catch (error: unknown) {
        throw new HarnessHomeError(
          "HARNESS_HOME_COPY_FAILED",
          `Could not record the copy of "${desired}": ${errorMessage(error)}`
        );
      }
      if (setAside) {
        await rename(desired, setAside).catch((error: unknown) => {
          throw new HarnessHomeError(
            "HARNESS_HOME_COPY_FAILED",
            `Could not set aside "${desired}" as "${setAside}": ${errorMessage(error)}`
          );
        });
        markProtectedPlaces(placeList([setAside]));
      }
      await copyIntoStaging(active, desired, staging, options);
      const finalHistory = uniquePaths([...history, desired]);
      // The folder about to be used passes the same guards before the ready
      // record and the switch.
      await assertUsableFolder(
        desired,
        checksFor(finalHistory, { ...context, history: finalHistory })
      );
      // Copy, verify, record ready, switch: the record names the new folder
      // before the rename makes it the folder in use.
      try {
        await writeHarnessHomeConfig(
          {
            version: HARNESS_HOME_CONFIG_VERSION,
            home: desired,
            active: desired,
            staging,
            ...(finalHistory.length ? { history: finalHistory } : {}),
            checks,
          },
          options
        );
        readyRecord = true;
      } catch (error: unknown) {
        throw new HarnessHomeError(
          "HARNESS_HOME_COPY_FAILED",
          `Could not record the ready copy of "${desired}": ${errorMessage(error)}`
        );
      }
      if (existsSync(desired)) {
        const info = await lstat(desired);
        if (!info.isDirectory() || (await readdir(desired)).length > 0) {
          throw new HarnessHomeError(
            "HARNESS_HOME_NOT_EMPTY",
            `"${desired}" is not empty; choose a new or empty folder`
          );
        }
        await rmdir(desired);
      }
      await rename(staging, desired);
    } catch (error: unknown) {
      options?.warn?.(
        `Could not switch the harness home to "${desired}": ${errorMessage(error)}`
      );
      if (staging) {
        await rm(staging, { recursive: true, force: true }).catch(() => undefined);
      }
      // The failure record must not overwrite a record whose active folder
      // was changed by someone else; the lock makes that a safety net.
      if (!readyRecord) {
        const current = await readHarnessHomeRecord(options);
        if (
          current.state === "ok" &&
          current.config.active &&
          (await canonicalize(absolute(current.config.active, homeDir))) === desired
        ) {
          options?.warn?.(
            `Left the folder record at "${file}" naming the newer active folder "${desired}"`
          );
          markProtectedPlaces(placeList());
          setResolvedHarnessHome(desired);
          return harnessHomeState(options);
        }
      }
      if (error instanceof HarnessHomeError) {
        return fail(
          error.reason,
          desired,
          readyRecord ? desired : active
        );
      }
      return fail(
        "HARNESS_HOME_COPY_FAILED",
        desired,
        readyRecord ? desired : active
      );
    }

    const finalHistory = uniquePaths([...history, desired]);
    try {
      await options?.afterSwitch?.();
      await writeHarnessHomeConfig(
        {
          version: HARNESS_HOME_CONFIG_VERSION,
          home: desired,
          active: desired,
          ...(finalHistory.length ? { history: finalHistory } : {}),
          checks,
        },
        options
      );
    } catch (error: unknown) {
      // The ready record already names the new folder; the stale staging field
      // is cleaned by the next start.
      options?.warn?.(
        `Copied the harness home to "${desired}" but could not finish its record at "${file}": ${errorMessage(error)}`
      );
    }
    return finishOn(desired, placeList());
  });
}

/**
 * @description Choose the global folder for the next start
 * @summary Validates and stores `{ path }` outside the folder itself under the
 * record lock, with the same rules the start uses: new or empty, or an earlier
 * folder named by the record; not inside a workspace, the server root or the
 * persistence root, and not containing them; not nested with the folder in use,
 * the default, the config folder or another earlier folder; inside the allowed
 * roots; not a protected place. The roots checked are stored with the choice.
 * Never copies now: the next start copies and switches.
 * @param {unknown} input - `{ path }` body of `PUT /harness-home`.
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<HarnessHomeState>} the state, with `restartRequired: true`.
 * @throws {HarnessHomeError} with a reason code and the HTTP status.
 * @function chooseHarnessHome
 * @category Home
 */
export async function chooseHarnessHome(
  input: unknown,
  options?: HarnessHomeOptions
): Promise<HarnessHomeState> {
  if (harnessHomeEnv(options)) {
    throw new HarnessHomeError(
      "HARNESS_HOME_ENV_READ_ONLY",
      "The global folder is set by the environment variable HARNESS__HOME and cannot be changed here"
    );
  }
  const raw =
    typeof input === "string"
      ? input
      : (input as { path?: unknown } | null)?.path;
  if (typeof raw !== "string" || !raw.trim()) {
    throw new HarnessHomeError("HARNESS_HOME_EMPTY", "Type the folder path");
  }
  const expanded = expandHarnessHomePath(raw.trim(), homeOf(options));
  if (
    !isAbsolute(expanded) ||
    (platformOf(options) === "win32" &&
      !/^[A-Za-z]:[\\/]/.test(expanded) &&
      !expanded.startsWith("\\\\"))
  ) {
    throw new HarnessHomeError(
      "HARNESS_HOME_RELATIVE",
      "Type the full path of the folder"
    );
  }
  const homeDir = homeOf(options);
  const defaultHome = defaultHarnessHome(options);
  const configDir = harnessHomeConfigDir(options);

  return withRecordLock(options, async () => {
    const recordRead = await readHarnessHomeRecord(options);
    if (recordRead.state === "invalid") {
      throw recordError(recordRead.file, recordRead.problem);
    }
    const config = recordRead.state === "ok" ? recordRead.config : undefined;
    const activeRaw = config?.active
      ? absolute(config.active, homeDir)
      : defaultHome;
    const active = await canonicalize(activeRaw);
    if (config?.active && active !== (await canonicalize(defaultHome))) {
      const activeKind = await statKind(active);
      if (activeKind === "dangling") {
        throw folderMissingError(active, "is a dangling symbolic link");
      }
      if (activeKind === "missing" || activeKind === "error") {
        throw folderMissingError(active, "is missing");
      }
      if (activeKind !== "directory") {
        throw folderMissingError(active, "is not a folder");
      }
    }
    const history = uniquePaths(
      await Promise.all(
        (config?.history ?? []).map((entry) =>
          canonicalize(absolute(entry, homeDir))
        )
      )
    );
    if (
      config?.version === 1 &&
      active !== (await canonicalize(defaultHome)) &&
      !history.includes(active)
    ) {
      history.push(active);
    }
    const candidate = await canonicalize(resolve(expanded));
    if (candidate === active) {
      const checks = await checksOf(options);
      await writeHarnessHomeConfig(
        {
          version: HARNESS_HOME_CONFIG_VERSION,
          home: active,
          active,
          ...(history.length ? { history } : {}),
          checks,
        },
        options
      );
      markProtectedPlaces([
        defaultHome,
        configDir,
        active,
        ...history,
      ]);
      return harnessHomeState(options);
    }
    const checks = await checksOf(options);
    const context: HarnessHomeValidationContext = {
      allowedRoots: checks.allowedRoots,
      workspaces: checks.workspaces,
      serverRoot: checks.serverRoot,
      persistenceRoot: checks.persistenceRoot,
      active,
      defaultHome: await canonicalize(defaultHome),
      configDir: await canonicalize(configDir),
      history,
    };
    await validateHarnessHomeTarget(candidate, context, "choice");
    await writeHarnessHomeConfig(
      {
        version: HARNESS_HOME_CONFIG_VERSION,
        home: candidate,
        active,
        ...(history.length ? { history } : {}),
        checks,
      },
      options
    );
    // The pending folder is protected from workspaces created before restart.
    markProtectedPlaces([
      defaultHome,
      configDir,
      active,
      candidate,
      ...history,
    ]);
    return harnessHomeState(options);
  });
}
