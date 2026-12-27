/**
 * @module home/harnessHome
 * @description The one owner of the global folder of the harness (`HARNESS__HOME`)
 * @summary Resolves the folder at start in a fixed order: the non-empty
 * `HARNESS__HOME` environment variable wins (the field is then read only), then
 * the stored choice kept outside the folder in the OS config folder, then the
 * default `~/.decaf-harness`. A stored choice different from the folder in use
 * is copied at the next start through a sibling staging folder, verified entry
 * by entry (type, mode, size, content and link target) and renamed into place;
 * only then is it used. Any failure keeps the old folder in use, records the
 * reason and leaves the old folder untouched. The candidate folder is accepted
 * only when it is new or empty, is not inside a workspace (and holds none), is
 * not nested with the folder in use, and passes the server folder guards.
 */
import { createHash } from "node:crypto";
import { constants as fsConstants, existsSync } from "node:fs";
import {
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
  writeFile,
  chmod,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  resolve,
  sep,
} from "node:path";
import { randomBytes } from "node:crypto";
import { Service } from "@decaf-ts/core";
import { setResolvedHarnessHome } from "../config";
import {
  isFilesystemRoot,
  isForbiddenWorkspaceRoot,
  isSameOrInside,
} from "../workspace/paths";
import { HarnessHomeError } from "./errors";

/** Version written in the config file. */
export const HARNESS_HOME_CONFIG_VERSION = 1;

/** Error the state carries when a copy of the chosen folder fails. */
export interface HarnessHomeLastError {
  readonly message: string;
  readonly at: number;
}

/** Stored choice, kept outside the folder itself in the OS config folder. */
export interface HarnessHomeConfig {
  readonly version: number;
  /** Chosen folder (next to use). */
  readonly home?: string;
  /** Folder last activated after a verified copy. */
  readonly active?: string;
  /** Reason of the last failed copy, when there was one. */
  readonly lastError?: HarnessHomeLastError;
}

/** Where the folder in use comes from. */
export type HarnessHomeSource = "env" | "choice" | "default";

/**
 * @description State of the global folder answered by `GET /harness-home`
 * @summary `home` is the folder in use, `pending` the folder chosen for the
 * next start when it differs, `error` the reason of a failed copy.
 * @interface HarnessHomeState
 * @category Home
 */
export interface HarnessHomeState {
  readonly home: string;
  readonly source: HarnessHomeSource;
  readonly readOnly: boolean;
  readonly pending: string | null;
  readonly restartRequired: boolean;
  readonly error: string | null;
  readonly defaultHome: string;
}

/** Test seams and environment overrides of the owner. */
export interface HarnessHomeOptions {
  /** Environment read (defaults to `process.env`). */
  readonly env?: NodeJS.ProcessEnv;
  /** User home directory (defaults to `os.homedir()`). */
  readonly homeDir?: string;
  /** Platform for the config folder convention (defaults to `process.platform`). */
  readonly platform?: NodeJS.Platform;
  /** Explicit config file (defaults to the OS config convention). */
  readonly configFile?: string;
  /** Allowed root folders (defaults to the workspace registry's or cwd/home/tmp). */
  readonly allowedRoots?: readonly string[];
  /** Registered workspace roots (defaults to the workspace registry's list). */
  readonly workspaces?: readonly string[];
  /** Called right before the staging folder is renamed into place (tests). */
  readonly beforeCommit?: () => void | Promise<void>;
  /** Called after each copied entry (tests and diagnostics). */
  readonly onProgress?: (entry: string) => void;
  /** Warning sink (defaults to a no-op). */
  readonly warn?: (message: string) => void;
  /**
   * Whether to ask `harness-workspace-registry` for allowed roots and
   * workspaces. The start skips it: the service graph is not booted yet and
   * resolving it would boot an adapter before persistence.
   */
  readonly useRegistry?: boolean;
}

interface RegistryLike {
  list(...args: unknown[]): Promise<Array<{ path?: string }>>;
  allowedRootPaths?(): Promise<string[]>;
}

function envOf(options?: HarnessHomeOptions): NodeJS.ProcessEnv {
  return options?.env ?? process.env;
}

function homeOf(options?: HarnessHomeOptions): string {
  return options?.homeDir ?? homedir();
}

function platformOf(options?: HarnessHomeOptions): NodeJS.Platform {
  return options?.platform ?? process.platform;
}

function expand(value: string, home: string): string {
  if (value === "~") return home;
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return join(home, value.slice(2));
  }
  return value;
}

function absolute(value: string, home: string): string {
  const expanded = expand(value.trim(), home);
  return isAbsolute(expanded) ? resolve(expanded) : resolve(expanded);
}

/**
 * @description Default global folder (`~/.decaf-harness`)
 * @param {HarnessHomeOptions} [options] - environment overrides.
 * @return {string} the absolute default folder.
 * @function defaultHarnessHome
 * @category Home
 */
export function defaultHarnessHome(options?: HarnessHomeOptions): string {
  return join(homeOf(options), ".decaf-harness");
}

/**
 * @description Value of the `HARNESS__HOME` environment variable
 * @param {HarnessHomeOptions} [options] - environment overrides.
 * @return {string|undefined} the trimmed absolute folder, or `undefined` when unset.
 * @function harnessHomeEnv
 * @category Home
 */
export function harnessHomeEnv(options?: HarnessHomeOptions): string | undefined {
  const configured = envOf(options).HARNESS__HOME?.trim();
  if (!configured) return undefined;
  return absolute(configured, homeOf(options));
}

/**
 * @description Config file that keeps the choice outside the folder
 * @summary Uses the OS conventions: `$XDG_CONFIG_HOME/decaf-harness/home.json`
 * (or `~/.config/decaf-harness/home.json`) on POSIX, `%APPDATA%` or
 * `~/AppData/Roaming/decaf-harness/home.json` on Windows and
 * `~/Library/Application Support/decaf-harness/home.json` on macOS.
 * @param {HarnessHomeOptions} [options] - environment, home and platform overrides.
 * @return {string} the absolute config file path.
 * @function harnessHomeConfigFile
 * @category Home
 */
export function harnessHomeConfigFile(options?: HarnessHomeOptions): string {
  if (options?.configFile) return absolute(options.configFile, homeOf(options));
  const env = envOf(options);
  const home = homeOf(options);
  const platform = platformOf(options);
  let base: string;
  if (platform === "win32") {
    base = env.APPDATA?.trim() || join(home, "AppData", "Roaming");
  } else if (platform === "darwin") {
    base = join(home, "Library", "Application Support");
  } else {
    base = env.XDG_CONFIG_HOME?.trim() || join(home, ".config");
  }
  return join(base, "decaf-harness", "home.json");
}

/**
 * @description Read the stored choice, tolerating a missing or invalid file
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<HarnessHomeConfig | undefined>} the stored choice or `undefined`.
 * @function readHarnessHomeConfig
 * @category Home
 */
export async function readHarnessHomeConfig(
  options?: HarnessHomeOptions
): Promise<HarnessHomeConfig | undefined> {
  const file = harnessHomeConfigFile(options);
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      options?.warn?.(
        `Could not read the harness home choice at "${file}": ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    return undefined;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    const home = typeof parsed.home === "string" && parsed.home.trim() ? parsed.home.trim() : undefined;
    const active =
      typeof parsed.active === "string" && parsed.active.trim() ? parsed.active.trim() : undefined;
    const error =
      parsed.lastError &&
      typeof parsed.lastError === "object" &&
      typeof (parsed.lastError as Record<string, unknown>).message === "string"
        ? {
            message: String((parsed.lastError as Record<string, unknown>).message),
            at: Number((parsed.lastError as Record<string, unknown>).at) || 0,
          }
        : undefined;
    return {
      version: Number(parsed.version) || HARNESS_HOME_CONFIG_VERSION,
      ...(home ? { home } : {}),
      ...(active ? { active } : {}),
      ...(error ? { lastError: error } : {}),
    };
  } catch (error: unknown) {
    options?.warn?.(
      `Ignored an invalid harness home choice at "${file}": ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return undefined;
  }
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
  await writeFile(temporary, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  await chmod(temporary, 0o600);
  await rename(temporary, file);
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
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        return target;
      }
      const parent = dirname(cursor);
      if (parent === cursor) return target;
      missing.push(basename(cursor));
      cursor = parent;
    }
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function registry(options?: HarnessHomeOptions): RegistryLike | undefined {
  if (options?.useRegistry === false) return undefined;
  try {
    return Service.get("harness-workspace-registry") as unknown as RegistryLike;
  } catch {
    return undefined;
  }
}

async function allowedRootsOf(options?: HarnessHomeOptions): Promise<string[]> {
  const configured = options?.allowedRoots;
  if (configured) {
    return Promise.all(configured.map((root) => canonicalize(expand(root, homeOf(options)))));
  }
  const service = registry(options);
  if (service && typeof service.allowedRootPaths === "function") {
    try {
      return await Promise.all((await service.allowedRootPaths()).map((root) => canonicalize(root)));
    } catch {
      // Fall through to the default roots.
    }
  }
  const fallback = [process.cwd(), homeOf(options), tmpdir()];
  const canonical: string[] = [];
  for (const root of fallback) {
    const real = await canonicalize(root);
    if (!isFilesystemRoot(real) && !canonical.includes(real)) canonical.push(real);
  }
  return canonical;
}

async function workspacesOf(options?: HarnessHomeOptions): Promise<string[]> {
  if (options?.workspaces) {
    return Promise.all(options.workspaces.map((root) => canonicalize(root)));
  }
  const service = registry(options);
  if (!service) return [];
  try {
    const list = await service.list();
    return await Promise.all(
      list
        .map((view) => view?.path)
        .filter((path): path is string => typeof path === "string" && path.length > 0)
        .map((path) => canonicalize(path))
    );
  } catch {
    return [];
  }
}

async function assertEmptyOrNew(target: string): Promise<void> {
  let info;
  try {
    info = await stat(target);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw new HarnessHomeError(
      "HARNESS_HOME_COPY_FAILED",
      `Could not read "${target}": ${errorMessage(error)}`
    );
  }
  if (!info.isDirectory()) {
    throw new HarnessHomeError(
      "HARNESS_HOME_NOT_EMPTY",
      `"${target}" is not a folder; choose a new or empty folder`
    );
  }
  const entries = await readdir(target);
  if (entries.length > 0) {
    throw new HarnessHomeError(
      "HARNESS_HOME_NOT_EMPTY",
      `"${target}" is not empty; choose a new or empty folder`
    );
  }
}

/**
 * Validate a candidate folder without touching it.
 * @param candidate - canonical target folder.
 * @param active - canonical folder currently in use.
 * @param options - owner options.
 * @returns the canonical target path.
 */
async function validateTarget(
  candidate: string,
  active: string,
  options?: HarnessHomeOptions
): Promise<void> {
  const defaultHome = await canonicalize(defaultHarnessHome(options));
  if (candidate !== defaultHome && isForbiddenWorkspaceRoot(candidate)) {
    throw new HarnessHomeError(
      "HARNESS_HOME_FORBIDDEN",
      `"${candidate}" is a protected system or secret location`
    );
  }
  if (
    isFilesystemRoot(candidate) ||
    candidate.split(sep).filter(Boolean).length < 2
  ) {
    throw new HarnessHomeError(
      "HARNESS_HOME_FORBIDDEN",
      `"${candidate}" is a protected location`
    );
  }
  const allowed = await allowedRootsOf(options);
  if (!allowed.some((root) => isSameOrInside(root, candidate))) {
    throw new HarnessHomeError(
      "HARNESS_HOME_NOT_ALLOWED",
      `"${candidate}" is outside the allowed folders`
    );
  }
  for (const workspace of await workspacesOf(options)) {
    if (isSameOrInside(workspace, candidate)) {
      throw new HarnessHomeError(
        "HARNESS_HOME_INSIDE_WORKSPACE",
        `"${candidate}" is inside the workspace "${workspace}"`
      );
    }
    if (isSameOrInside(candidate, workspace)) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NESTED",
        `"${candidate}" contains the workspace "${workspace}"`
      );
    }
  }
  if (
    candidate !== active &&
    (isSameOrInside(active, candidate) || isSameOrInside(candidate, active))
  ) {
    throw new HarnessHomeError(
      "HARNESS_HOME_NESTED",
      `"${candidate}" is nested with the folder in use "${active}"`
    );
  }
  await assertEmptyOrNew(candidate);
}

interface TreeEntry {
  readonly path: string;
  readonly type: "file" | "directory" | "symlink";
  readonly mode: number;
  readonly size?: number;
  readonly sha256?: string;
  readonly link?: string;
}

async function sha256Of(path: string): Promise<string> {
  const data = await readFile(path);
  return createHash("sha256").update(data).digest("hex");
}

/** Ordered manifest of a folder tree: every entry, with the attributes the copy must keep. */
async function manifest(root: string): Promise<TreeEntry[]> {
  const entries: TreeEntry[] = [];
  const walk = async (folder: string, relative: string): Promise<void> => {
    const names = (await readdir(folder)).sort();
    for (const name of names) {
      const path = join(folder, name);
      const rel = relative ? join(relative, name) : name;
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
        throw new HarnessHomeError(
          "HARNESS_HOME_COPY_FAILED",
          `Cannot copy special entry "${path}"`
        );
      }
    }
  };
  await walk(root, "");
  return entries;
}

async function copyTree(
  source: string,
  destination: string,
  relative: string,
  options?: HarnessHomeOptions
): Promise<void> {
  const names = (await readdir(source)).sort();
  for (const name of names) {
    const from = join(source, name);
    const to = join(destination, name);
    const rel = relative ? join(relative, name) : name;
    const info = await lstat(from);
    options?.onProgress?.(rel);
    if (info.isSymbolicLink()) {
      await symlink(await readlink(from), to);
    } else if (info.isDirectory()) {
      await mkdir(to, { mode: 0o700 });
      await copyTree(from, to, rel, options);
      await chmod(to, info.mode & 0o7777);
    } else if (info.isFile()) {
      await copyFile(from, to, fsConstants.COPYFILE_EXCL);
      await chmod(to, info.mode & 0o7777);
    } else {
      throw new HarnessHomeError(
        "HARNESS_HOME_COPY_FAILED",
        `Cannot copy special entry "${from}"`
      );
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

/**
 * @description Copy the old folder to the new one and verify it before use
 * @summary Copies into a sibling staging folder keeping file, directory and
 * symlink entries and their modes, verifies the full manifest (type, mode,
 * size, SHA-256 of each file, link target of each link) against the source,
 * then removes an empty target and renames the staging folder into place. A
 * failure removes only the staging folder; the source and any existing empty
 * target stay as they were.
 * @param {string} source - folder in use.
 * @param {string} target - chosen folder (new or empty).
 * @param {HarnessHomeOptions} [options] - test seams.
 * @return {Promise<void>} resolves when the target holds the verified copy.
 * @function migrateHarnessHome
 * @category Home
 */
export async function migrateHarnessHome(
  source: string,
  target: string,
  options?: HarnessHomeOptions
): Promise<void> {
  const sourcePath = await canonicalize(source);
  const targetPath = await canonicalize(target);
  await assertEmptyOrNew(targetPath);
  let sourceInfo;
  try {
    sourceInfo = await lstat(sourcePath);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      await mkdir(targetPath, { recursive: true, mode: 0o700 });
      return;
    }
    throw new HarnessHomeError(
      "HARNESS_HOME_COPY_FAILED",
      `Could not read "${sourcePath}": ${errorMessage(error)}`
    );
  }
  if (!sourceInfo.isDirectory()) {
    throw new HarnessHomeError(
      "HARNESS_HOME_COPY_FAILED",
      `The folder in use "${sourcePath}" is not a folder`
    );
  }
  const parent = dirname(targetPath);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const staging = join(
    parent,
    `.${basename(targetPath)}.harness-copy-${process.pid}-${randomBytes(4).toString("hex")}`
  );
  await mkdir(staging, { mode: 0o700 });
  try {
    await copyTree(sourcePath, staging, "", options);
    await chmod(staging, sourceInfo.mode & 0o7777);
    const sourceManifest = await manifest(sourcePath);
    const copyManifest = await manifest(staging);
    const mismatch = sameManifest(sourceManifest, copyManifest);
    if (mismatch !== undefined) {
      throw new HarnessHomeError(
        "HARNESS_HOME_COPY_FAILED",
        `The copy of "${sourcePath}" did not match at "${mismatch}"`
      );
    }
    await options?.beforeCommit?.();
    if (existsSync(targetPath)) {
      await assertEmptyOrNew(targetPath);
      await rmdir(targetPath);
    }
    await rename(staging, targetPath);
  } catch (error: unknown) {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    if (error instanceof HarnessHomeError) throw error;
    throw new HarnessHomeError(
      "HARNESS_HOME_COPY_FAILED",
      `Could not copy "${sourcePath}" to "${targetPath}": ${errorMessage(error)}`
    );
  }
}

/**
 * @description Read the state of the global folder without side effects
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<HarnessHomeState>} the state answered by `GET /harness-home`.
 * @function harnessHomeState
 * @category Home
 */
export async function harnessHomeState(
  options?: HarnessHomeOptions
): Promise<HarnessHomeState> {
  const homeDir = homeOf(options);
  const defaultHome = defaultHarnessHome(options);
  const iface = harnessHomeEnv(options);
  if (iface) {
    return {
      home: iface,
      source: "env",
      readOnly: true,
      pending: null,
      restartRequired: false,
      error: null,
      defaultHome,
    };
  }
  const config = await readHarnessHomeConfig(options);
  const active = config?.active ? absolute(config.active, homeDir) : defaultHome;
  const desired = config?.home ? absolute(config.home, homeDir) : active;
  const migrated = !config?.home || desired === active;
  const home = migrated ? desired : active;
  const source: HarnessHomeSource = !config?.home
    ? "default"
    : migrated
    ? "choice"
    : active === defaultHome
    ? "default"
    : "choice";
  return {
    home,
    source,
    readOnly: false,
    pending: migrated ? null : desired,
    restartRequired: !migrated,
    error: config?.lastError?.message ?? null,
    defaultHome,
  };
}

/**
 * @description Resolve and apply the global folder at server start
 * @summary Environment wins, else the stored choice is copied from the active
 * folder when it differs (verified, then renamed), else the default is used.
 * Sets the folder for every later reader through
 * {@link setResolvedHarnessHome}; a failed copy keeps the old folder, records
 * the reason for `GET /harness-home` and never touches its content.
 * @param {HarnessHomeOptions} [options] - test seams and environment overrides.
 * @return {Promise<HarnessHomeState>} the state after the resolution.
 * @function resolveHarnessHomeAtStart
 * @category Home
 */
export async function resolveHarnessHomeAtStart(
  options?: HarnessHomeOptions
): Promise<HarnessHomeState> {
  const homeDir = homeOf(options);
  const iface = harnessHomeEnv(options);
  if (iface) {
    setResolvedHarnessHome(iface);
    return harnessHomeState(options);
  }
  const defaultHome = defaultHarnessHome(options);
  const config = await readHarnessHomeConfig(options);
  if (!config?.home) {
    const active = config?.active ? absolute(config.active, homeDir) : defaultHome;
    setResolvedHarnessHome(active);
    return harnessHomeState(options);
  }
  const desired = absolute(config.home, homeDir);
  const active = config?.active ? absolute(config.active, homeDir) : defaultHome;
  if (desired === active) {
    setResolvedHarnessHome(active);
    if (config.lastError) {
      await writeHarnessHomeConfig(
        { version: HARNESS_HOME_CONFIG_VERSION, home: active, active },
        options
      ).catch(() => undefined);
    }
    return harnessHomeState(options);
  }
  try {
    const canonicalActive = await canonicalize(active);
    const canonicalDesired = await canonicalize(desired);
    // A target that already holds a complete copy of the active folder is a
    // migration that finished before its bookkeeping (killed after the rename,
    // or a config write that failed): adopt it instead of copying again.
    let alreadyCopied = false;
    try {
      if (existsSync(canonicalDesired)) {
        const existing = await lstat(canonicalDesired);
        if (existing.isDirectory()) {
          const sourceManifest = existsSync(canonicalActive)
            ? await manifest(canonicalActive)
            : [];
          const targetManifest = await manifest(canonicalDesired);
          alreadyCopied =
            targetManifest.length > 0 &&
            sameManifest(sourceManifest, targetManifest) === undefined;
        }
      }
    } catch {
      alreadyCopied = false;
    }
    if (!alreadyCopied) {
      await validateTarget(canonicalDesired, canonicalActive, { ...options, useRegistry: false });
      await migrateHarnessHome(canonicalActive, canonicalDesired, options);
    }
    try {
      await writeHarnessHomeConfig(
        {
          version: HARNESS_HOME_CONFIG_VERSION,
          home: canonicalDesired,
          active: canonicalDesired,
        },
        options
      );
    } catch (error: unknown) {
      options?.warn?.(
        `Copied the harness home to "${canonicalDesired}" but could not record it: ${errorMessage(error)}`
      );
    }
    setResolvedHarnessHome(canonicalDesired);
  } catch (error: unknown) {
    const message = errorMessage(error);
    options?.warn?.(`Kept the harness home "${active}": ${message}`);
    await writeHarnessHomeConfig(
      {
        version: HARNESS_HOME_CONFIG_VERSION,
        home: desired,
        active,
        lastError: { message, at: Date.now() },
      },
      options
    ).catch(() => undefined);
    setResolvedHarnessHome(active);
  }
  return harnessHomeState(options);
}

/**
 * @description Choose the global folder for the next start
 * @summary Validates and stores `{ path }` outside the folder itself. Never
 * copies now: the next start copies and switches. Refuses when
 * `HARNESS__HOME` sets the folder, when the path is empty or relative, when it
 * is not new or empty, inside or around a workspace, nested with the folder in
 * use, protected or outside the allowed roots.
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
  const raw = typeof input === "string" ? input : (input as { path?: unknown } | null)?.path;
  if (typeof raw !== "string" || !raw.trim()) {
    throw new HarnessHomeError("HARNESS_HOME_EMPTY", "Type the folder path");
  }
  const expanded = expand(raw.trim(), homeOf(options));
  if (!isAbsolute(expanded) || (platformOf(options) === "win32" && !/^[A-Za-z]:[\\/]/.test(expanded) && !expanded.startsWith("\\\\"))) {
    throw new HarnessHomeError("HARNESS_HOME_RELATIVE", "Type the full path of the folder");
  }
  const candidate = await canonicalize(resolve(expanded));
  const defaultHome = defaultHarnessHome(options);
  const config = await readHarnessHomeConfig(options);
  const active = config?.active ? absolute(config.active, homeOf(options)) : defaultHome;
  const canonicalActive = await canonicalize(active);
  if (candidate === canonicalActive) {
    await writeHarnessHomeConfig(
      { version: HARNESS_HOME_CONFIG_VERSION, home: active, active },
      options
    );
    return harnessHomeState(options);
  }
  await validateTarget(candidate, canonicalActive, options);
  await writeHarnessHomeConfig(
    { version: HARNESS_HOME_CONFIG_VERSION, home: candidate, active },
    options
  );
  return harnessHomeState(options);
}
