/**
 * @module persistence/lockFile
 * @description The one file lock protocol shared by the persistence locks and the
 * global folder record lock
 * @summary An owner record is written beside the lock and hard linked into place
 * so the lock appears with a complete owner in one step. Recovery of a dead
 * lock runs under an exclusive `.claim` lock of its own, re-reads and judges
 * the owner under that claim, so two waiters never both remove the same dead
 * lock and never delete a lock another waiter just took.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import {
  link,
  lstat,
  open,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Logging } from "@decaf-ts/logging";
import {
  endedBeforeReboot,
  newLockOwner,
  ownerState,
  parseLockOwner,
  type LockOwner,
  type OwnerState,
} from "./lockOwner";

const log = Logging.for("HarnessLockFile");

/** Time between two attempts to take or read a lock. */
export const LOCK_RETRY_MS = 25;
/** Attempts to release our own lock when a read or a delete fails for a moment. */
export const RELEASE_ATTEMPTS = 10;

/** Answers of a file system that has no hard links. */
const NO_HARD_LINKS = ["EPERM", "ENOTSUP", "ENOSYS", "EOPNOTSUPP"];
const DISK_FULL = ["ENOSPC", "EDQUOT"];

/** The errno code of a file system failure, or an empty text. */
export function errorCode(error: unknown): string {
  return (error as NodeJS.ErrnoException)?.code ?? "";
}

const deleting = new AsyncLocalStorage<true>();

/**
 * @description Run a delete whose table lock may be taken on a full disk
 * @summary A full disk has no room for the owner, but it takes an empty file,
 * and that excludes the other servers as well. Only a delete may go on like
 * this, since it frees space. If its process dies, the lock names no owner and
 * stays until someone deletes it.
 * @template T - the result of the delete.
 * @param {function(): Promise<T>} work - the delete.
 * @return {Promise<T>} the result of the work.
 * @function withDeleteLock
 * @category Persistence
 */
export function withDeleteLock<T>(work: () => Promise<T>): Promise<T> {
  return deleting.run(true, work);
}

/**
 * @description A lock file as found
 * @summary `id` tells one lock from the next at the same path; `mtimeMs` is
 * the time the file was last changed, for the grace of an incomplete record.
 * @interface FoundLock
 * @category Persistence
 */
export interface FoundLock {
  readonly id: string;
  readonly owner?: LockOwner;
  /** The file exists but its record could not be read; it proves nothing about the owner. */
  readonly unreadable?: true;
  readonly mtimeMs: number;
}

/**
 * @description Read a lock file and its owner
 * @param {string} path - the lock file.
 * @return {Promise<FoundLock|undefined>} the lock, or `undefined` when there is none.
 * @function readLockFile
 * @category Persistence
 */
export async function readLockFile(
  path: string
): Promise<FoundLock | undefined> {
  try {
    const { ino, mtimeNs } = await lstat(path, { bigint: true });
    const mtimeMs = Number(mtimeNs / 1_000_000n);
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (error: unknown) {
      if (errorCode(error) === "ENOENT") return undefined;
      return { id: `${ino}:${mtimeNs}`, unreadable: true, mtimeMs };
    }
    const owner = parseLockOwner(text);
    return { id: owner?.token ?? `${ino}:${mtimeNs}`, owner, mtimeMs };
  } catch (error: unknown) {
    if (errorCode(error) === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * An id read again after a transient failure, for a lock file this process just
 * created: `readOwnToken` answers only when the file is readable and carries our
 * token, retrying while it cannot be read; `readLockId` answers the first id
 * the file gives, retrying while the read fails or the file is not seen.
 */
async function readOwnToken(
  path: string,
  token: string
): Promise<string | undefined> {
  let attempt = 0;
  const next = async (): Promise<string | undefined> => {
    if (attempt) await delay(LOCK_RETRY_MS);
    attempt += 1;
    try {
      const found = await readLockFile(path);
      if (found?.id === token) return found.id;
      if (found && !found.unreadable) return undefined;
    } catch {
      // A moment's failure: try again while attempts remain.
    }
    return attempt < RELEASE_ATTEMPTS ? next() : undefined;
  };
  return next();
}

async function readLockId(path: string): Promise<string | undefined> {
  let id: string | undefined;
  for (let attempt = 0; attempt < RELEASE_ATTEMPTS; attempt++) {
    if (attempt) await delay(LOCK_RETRY_MS);
    try {
      const found = await readLockFile(path);
      if (found && !found.unreadable) return found.id;
      id = found?.id ?? id;
    } catch {
      // A moment's failure: try again.
    }
  }
  return id;
}

/**
 * @description Create a lock file with its owner inside, atomically
 * @summary The owner record is written to a sibling temporary file and hard
 * linked into place, so every reader sees either no lock or a complete owner.
 * Without hard links, or on a full disk, the file is opened exclusively and the
 * owner written in place; a crash in between leaves an empty record that the
 * waiter may claim after a short grace (see `FoundLock.mtimeMs`).
 * @param {string} path - lock file path.
 * @param {LockOwner} owner - owner of this acquisition.
 * @param {function(string): void} [remember] - called when a lock was made but could not be read back yet.
 * @return {Promise<string|undefined>} the token when created, `undefined` when the lock already exists.
 * @function createLockFile
 * @category Persistence
 */
export async function createLockFile(
  path: string,
  owner: LockOwner,
  remember?: (token: string) => void
): Promise<string | undefined> {
  const temp = `${path}.${owner.token}.tmp`;
  const record = JSON.stringify(owner);
  try {
    await writeFile(temp, record, { flag: "wx" });
    await link(temp, path);
    return owner.token;
  } catch (error: unknown) {
    const code = errorCode(error);
    if (code === "EEXIST") {
      // A network file system can create the link and still answer EEXIST; a
      // read that fails right after must not lose our own lock. The token is
      // kept so the lock is recognised when a read works again.
      const id = await readOwnToken(path, owner.token);
      if (id === undefined && remember) remember(owner.token);
      return id;
    }
    if (NO_HARD_LINKS.includes(code) || DISK_FULL.includes(code)) {
      return createInPlace(path, record, owner.token);
    }
    throw error;
  } finally {
    await rm(temp, { force: true }).catch(() => undefined);
  }
}

/**
 * Create a lock file and then write its owner, for a file system without hard
 * links or a full disk. On a full disk a delete goes on with what fits; any
 * other work fails and takes its file away.
 */
async function createInPlace(
  path: string,
  record: string,
  token: string
): Promise<string | undefined> {
  const file = await open(path, "wx").catch((error: unknown) => {
    if (errorCode(error) === "EEXIST") return undefined;
    throw error;
  });
  if (!file) return undefined;
  let written = false;
  try {
    await file.writeFile(record);
    written = true;
  } catch (error: unknown) {
    if (!DISK_FULL.includes(errorCode(error)) || !deleting.getStore()) {
      // Ours for sure: nobody else removes an incomplete lock.
      await rm(path, { force: true });
      throw error;
    }
  } finally {
    await file.close();
  }
  return written ? token : readLockId(path);
}

/**
 * @description Remove a lock file, only while it is still the one with the given id
 * @summary A read or delete that fails for a moment is retried; only a read
 * that succeeded can prove the lock belongs to someone else. Answers `false`
 * when the file could not be released and may still be ours.
 * @param {string} path - lock file path.
 * @param {string} id - id of the acquisition to release.
 * @param {string} [label] - wording of the log lines.
 * @return {Promise<boolean>} whether the lock is no longer present as ours.
 * @function removeOwnLockFile
 * @category Persistence
 */
export async function removeOwnLockFile(
  path: string,
  id: string,
  label = "Lock"
): Promise<boolean> {
  let lastError: unknown;
  for (let attempt = 0; attempt < RELEASE_ATTEMPTS; attempt++) {
    if (attempt) await delay(LOCK_RETRY_MS);
    try {
      const found = await readLockFile(path);
      if (!found) {
        log.warn(`${label} "${path}" was no longer ours at release`);
        return true;
      }
      if (found.unreadable) {
        lastError = "the lock file could not be read";
        continue;
      }
      if (found.id !== id) {
        log.warn(`${label} "${path}" was no longer ours at release`);
        return true;
      }
      await rm(path, { force: true });
      return true;
    } catch (error: unknown) {
      lastError = error;
    }
  }
  log.warn(`Could not release ${label.toLowerCase()} "${path}": ${String(lastError)}`);
  return false;
}

/**
 * @description Judge the owner of a lock file, a reboot included
 * @param {string} path - the lock file.
 * @param {LockOwner|undefined} owner - the owner read from it.
 * @param {boolean} [seenAlive] - this same owner was already found alive.
 * @return {Promise<OwnerState>} `alive`, `dead` or `unknown`.
 * @function lockOwnerState
 * @category Persistence
 */
export async function lockOwnerState(
  path: string,
  owner: LockOwner | undefined,
  seenAlive = false
): Promise<OwnerState> {
  if (!owner) return "unknown";
  const state = await ownerState(owner, seenAlive);
  if (state !== "unknown") return state;
  return (await endedBeforeReboot(owner, dirname(path))) ? "dead" : "unknown";
}

/**
 * @description Remove a lock whose owner is proven dead, under an atomic claim
 * @summary The removal runs under an exclusive `.claim` lock, and the owner is
 * read and judged again under it, so a lock that another waiter took meanwhile
 * is never removed. The claim is a lock file with an owner too: one left by a
 * dead process is removed by this same rule.
 * @param {string} path - lock file path.
 * @param {function(FoundLock, string): Promise<boolean>} isDead - judges the found lock at this path.
 * @return {Promise<boolean>} whether a dead lock was removed.
 * @function removeDeadLockByClaim
 * @category Persistence
 */
export async function removeDeadLockByClaim(
  path: string,
  isDead: (found: FoundLock, path: string) => Promise<boolean>
): Promise<boolean> {
  const found = await readLockFile(path);
  if (!found || !(await isDead(found, path))) return false;
  const claim = `${path}.claim`;
  const claimId = await createLockFile(claim, await newLockOwner());
  if (!claimId) {
    await removeDeadLockByClaim(claim, isDead);
    return false;
  }
  try {
    const current = await readLockFile(path);
    if (!current || !(await isDead(current, path))) return false;
    await rm(path, { force: true });
    log.info(`Removed lock "${path}" of a dead server`, {
      pid: current.owner?.pid,
    });
    return true;
  } finally {
    await removeOwnLockFile(claim, claimId, "Lock claim");
  }
}
