import { AsyncLocalStorage } from "node:async_hooks";
import {
  link,
  lstat,
  mkdir,
  open,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { Logging } from "@decaf-ts/logging";
import { Lock, MultiLock } from "@decaf-ts/transactional-decorators";
import {
  HarnessError,
  PersistenceLockError,
  PersistenceLockTimeoutError,
} from "../../../shared/errors";
import {
  endedBeforeReboot,
  newLockOwner,
  ownerState,
  parseLockOwner,
  type LockOwner,
  type OwnerState,
} from "./lockOwner";

const log = Logging.for("HarnessPersistenceLock");

/**
 * Time one and the same lock file may block the writers of a table
 * @summary One adapter write holds the lock for milliseconds. Five seconds
 * with the same holder means it is stuck; failing with a clear error keeps the
 * request from hanging forever. Fixed on purpose: a setting would let a
 * deployment hide a stuck server.
 * @const PERSISTENCE_LOCK_WAIT_MS
 * @category Persistence
 */
export const PERSISTENCE_LOCK_WAIT_MS = 5_000;

/**
 * Time the other servers together may keep the writers of a table waiting
 * @summary Each of them releases its lock in time, but a waiter looks only now
 * and then and nothing gives it a turn, so behind a busy server it can miss the
 * free moments for many seconds. A minute is far above the waits seen with a
 * healthy one (14 s).
 * @const PERSISTENCE_LOCK_BUSY_MS
 * @category Persistence
 */
export const PERSISTENCE_LOCK_BUSY_MS = 60_000;

const LOCK_RETRY_MS = 25;
/** Attempts to release our own lock when a read or a delete fails for a moment. */
const RELEASE_ATTEMPTS = 10;

/** Answers of a file system that has no hard links. */
const NO_HARD_LINKS = ["EPERM", "ENOTSUP", "ENOSYS", "EOPNOTSUPP"];
const DISK_FULL = ["ENOSPC", "EDQUOT"];

const errorCode = (error: unknown): string =>
  (error as NodeJS.ErrnoException)?.code ?? "";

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

/** A lock file as found: `id` tells one lock from the next at the same path. */
interface FoundLock {
  id: string;
  owner?: LockOwner;
  /** The file exists but its record could not be read; it proves nothing about the owner. */
  unreadable?: true;
}

/** Read a lock file; `undefined` only when there is none. */
async function readLock(path: string): Promise<FoundLock | undefined> {
  try {
    const { ino, mtimeNs } = await lstat(path, { bigint: true });
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (error: unknown) {
      if (errorCode(error) === "ENOENT") return undefined;
      return { id: `${ino}:${mtimeNs}`, unreadable: true };
    }
    const owner = parseLockOwner(text);
    return { id: owner?.token ?? `${ino}:${mtimeNs}`, owner };
  } catch (error: unknown) {
    if (errorCode(error) === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * An id read again after a transient failure, for a lock file this process just
 * created: `ours` answers only when the file is readable and carries our token,
 * retrying while it cannot be read; `readLockId` answers the first id the file
 * gives, retrying while the read fails or the file is not seen.
 */
function readOwnToken(path: string, token: string): Promise<string | undefined> {
  let attempt = 0;
  const next = async (): Promise<string | undefined> => {
    if (attempt) await delay(LOCK_RETRY_MS);
    attempt += 1;
    try {
      const found = await readLock(path);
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
      const found = await readLock(path);
      if (found && !found.unreadable) return found.id;
      id = found?.id ?? id;
    } catch {
      // A moment's failure: try again.
    }
  }
  return id;
}

/**
 * Create a lock file with its owner inside and answer its id, or `undefined`
 * when the lock exists. The record is written beside it and hard linked into
 * place, so it appears in one step. Without hard links, or on a full disk, it is
 * written in place.
 */
async function createLock(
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
 * Create a lock file and then write its owner. A crash in between leaves an
 * incomplete record, which is a doubt like any other. On a full disk a delete
 * goes on with what fits; any other work fails and takes its file away.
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
  // The complete record already names the owner: a read that fails right after
  // the write cannot give the lock another id. A delete lock cut short on a full
  // disk is released by inode and time instead; its read is retried like the
  // token read after EEXIST.
  return written ? token : readLockId(path);
}

/**
 * Remove a lock file, only while it is still the one with the given id. A read
 * or delete that fails for a moment is retried; only a read that succeeded can
 * prove the lock belongs to someone else. Answers `false` when the file could
 * not be released and may still be ours.
 */
async function removeOwnLock(path: string, id: string): Promise<boolean> {
  let lastError: unknown;
  for (let attempt = 0; attempt < RELEASE_ATTEMPTS; attempt++) {
    if (attempt) await delay(LOCK_RETRY_MS);
    try {
      const found = await readLock(path);
      if (!found) {
        log.warn(`Persistence lock "${path}" was no longer ours at release`);
        return true;
      }
      if (found.unreadable) {
        lastError = "the lock file could not be read";
        continue;
      }
      if (found.id !== id) {
        log.warn(`Persistence lock "${path}" was no longer ours at release`);
        return true;
      }
      await rm(path, { force: true });
      return true;
    } catch (error: unknown) {
      lastError = error;
    }
  }
  log.warn(`Could not release persistence lock "${path}": ${String(lastError)}`);
  return false;
}

/** What can be proven about the owner of a lock file, a reboot included. */
async function lockState(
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
 * Remove a lock whose owner is proven dead. The removal runs under an exclusive
 * claim, and the owner is read and judged again under it, so a lock that another
 * waiter took meanwhile is never removed. The claim is a lock file with an owner
 * too: one left by a dead process is removed by this same rule.
 */
async function removeDeadLock(path: string): Promise<boolean> {
  const isDead = async (owner?: LockOwner): Promise<boolean> =>
    (await lockState(path, owner)) === "dead";
  if (!(await isDead((await readLock(path))?.owner))) return false;
  const claim = `${path}.claim`;
  const claimId = await createLock(claim, await newLockOwner());
  if (!claimId) {
    await removeDeadLock(claim);
    return false;
  }
  try {
    const current = (await readLock(path))?.owner;
    if (!(await isDead(current))) return false;
    await rm(path, { force: true });
    log.info(`Removed persistence lock "${path}" of a dead server`, {
      pid: current?.pid,
    });
    return true;
  } finally {
    await removeOwnLock(claim, claimId);
  }
}

/**
 * @description Lock of one table, across the processes of a data root
 * @summary Writers of this process queue in memory, without a limit. The first
 * of them takes the lock file, which carries its owner (see {@link LockOwner}).
 * A lock is removed only when its owner is proven dead; in any doubt it stays.
 * The time limit of a writer counts from its arrival, or from the moment this
 * process first saw that lock file when that is later: the writers queued behind
 * a stuck file do not wait one after the other, and the time spent behind healthy
 * writers of this process does not count. Each new lock file starts that limit
 * again; {@link PERSISTENCE_LOCK_BUSY_MS} limits the whole wait behind other servers.
 * @class PersistenceTableLock
 * @category Persistence
 */
class PersistenceTableLock extends Lock {
  private held?: string;
  /** Id of a lock this process made but could not release; the next writer treats it as ours. */
  private unreleased?: string;
  private blocked?: { by: string; since: number };
  /** Since when other servers keep this process from the lock. */
  private keptOutSince?: number;

  constructor(
    private readonly path: string,
    private readonly name: string
  ) {
    super();
  }

  /**
   * @description Queue behind the writers of this process and take the lock file
   * @param {...any} args - contextual arguments forwarded to the local queue.
   * @return {Promise<void>} resolves once the lock file is ours.
   * @throws {PersistenceLockTimeoutError} when one lock file, or the other servers
   * together, keep the lock past the limit.
   * @throws {PersistenceLockError} when the lock file cannot be read or written.
   */
  override async acquire(...args: any[]): Promise<void> {
    const arrived = performance.now();
    await super.acquire(...args);
    try {
      this.held = await this.takeLock(arrived);
    } catch (error: unknown) {
      super.release();
      if (error instanceof HarnessError) throw error;
      throw new PersistenceLockError(
        `The persistence lock of "${this.name}" could not be taken: ${this.path}; ${String(error)}`
      );
    }
  }

  /**
   * @description Remove the lock file, when still ours, and call the next writer
   * @param {...any} args - contextual arguments forwarded to the local queue.
   * @return {void}
   */
  override release(...args: any[]): void {
    const held = this.held;
    this.held = undefined;
    const release = held
      ? removeOwnLock(this.path, held).then(
          (removed) => {
            if (!removed) this.unreleased = held;
          },
          () => {
            this.unreleased = held;
          }
        )
      : Promise.resolve();
    void release.finally(() => super.release(...args));
  }

  private async takeLock(arrived: number): Promise<string> {
    await mkdir(dirname(this.path), { recursive: true });
    let aliveId: string | undefined;
    for (;;) {
      const found = await readLock(this.path);
      if (!found) {
        this.unreleased = undefined;
        const id = await createLock(this.path, await newLockOwner(), (token) => {
          this.unreleased = token;
        });
        if (!id) continue;
        this.unreleased = undefined;
        this.blocked = undefined;
        this.keptOutSince = undefined;
        return id;
      }
      // A lock this process made and could not release, or whose link answered
      // EEXIST while its read failed, is ours still: reuse it instead of
      // waiting on the live owner it names.
      if (this.unreleased && found.id === this.unreleased) {
        this.unreleased = undefined;
        this.blocked = undefined;
        this.keptOutSince = undefined;
        return found.id;
      }
      // A readable lock with another id is someone else's: forget our token.
      if (this.unreleased && !found.unreadable) this.unreleased = undefined;
      const state = await lockState(
        this.path,
        found.owner,
        found.id === aliveId
      );
      if (state === "alive") aliveId = found.id;
      if (state === "dead" && (await removeDeadLock(this.path))) continue;
      // A holder that dies gives its lock a new limit: it is about to go.
      const by = `${found.id} ${state}`;
      const now = performance.now();
      if (this.blocked?.by !== by) this.blocked = { by, since: now };
      this.keptOutSince ??= now;
      const waited = (since: number): number => now - Math.max(since, arrived);
      if (waited(this.blocked.since) >= PERSISTENCE_LOCK_WAIT_MS) {
        throw this.timeout(found.owner, state);
      }
      if (waited(this.keptOutSince) >= PERSISTENCE_LOCK_BUSY_MS) {
        throw new PersistenceLockTimeoutError(
          `Other harness servers kept the persistence lock of "${this.name}" busy for ` +
            `${PERSISTENCE_LOCK_BUSY_MS / 1000} s: ${this.path}. Try again`
        );
      }
      await delay(LOCK_RETRY_MS);
    }
  }

  private timeout(
    owner: LockOwner | undefined,
    state: string
  ): PersistenceLockTimeoutError {
    const holder = !owner
      ? "it does not say which server owns it"
      : `it belongs to process ${owner.pid} on host "${owner.host}" (${state})`;
    const message =
      `The persistence lock of "${this.name}" was not released: ${this.path}; ${holder}. ` +
      "Delete this file, and the one with the same name and .claim if there is one, " +
      "only when no harness server uses this data folder, on this or any other machine or container. " +
      "The lock left by a container that was restarted has to be deleted like this too";
    log.warn(message);
    return new PersistenceLockTimeoutError(message);
  }
}

/**
 * @description Table locks of one persistence data root, shared by its servers
 * @summary Replaces the library `FilesystemMultiLock`, whose lock files name no
 * owner and are waited for without a limit. Same folder and file names, so a
 * server with the library lock and one with this lock still exclude each other.
 * @class HarnessPersistenceLock
 * @category Persistence
 */
export class HarnessPersistenceLock extends MultiLock {
  constructor(private readonly lockDir: string) {
    super();
  }

  /**
   * @description Get or create the lock of one table
   * @param {string} name - the table name.
   * @return {Promise<Lock>} the table lock.
   */
  protected override async lockFor(name: string): Promise<Lock> {
    return (this.locks[name] ??= new PersistenceTableLock(
      join(this.lockDir, `${encodeURIComponent(name)}.lock`),
      name
    ));
  }
}
