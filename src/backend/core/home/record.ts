import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  endedBeforeReboot,
  newLockOwner,
  ownerState,
} from "../persistence/lockOwner";
import {
  createLockFile,
  LOCK_RETRY_MS,
  readLockFile,
  removeDeadLockByClaim,
  removeOwnLockFile,
  type FoundLock,
} from "../persistence/lockFile";
import { harnessHomeConfigFile } from "./locations";
import { HarnessHomeError } from "./errors";
import {
  absolute,
  canonicalize,
  errorCode,
  errorMessage,
  homeOf,
} from "./context";
import {
  HARNESS_HOME_CONFIG_VERSION,
  HARNESS_HOME_EMPTY_LOCK_GRACE_MS,
  HARNESS_HOME_LOCK_WAIT_MS,
} from "./constants";
import type {
  HarnessHomeChecks,
  HarnessHomeConfig,
  HarnessHomeLastError,
  HarnessHomeOptions,
} from "./interfaces";
import type { HarnessHomeRecordRead } from "./types";
import type { HarnessHomeReason } from "../../../shared/home";

/** Tokens of the record locks this process holds right now. */
const heldRecordLocks = new Set<string>();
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

export function parseRecord(raw: string): HarnessHomeConfig {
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
export async function withRecordLock<T>(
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
/** Write the record, comparing its active folder when a failure wants to overwrite it. */
export async function recordFailure(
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
