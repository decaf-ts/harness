import { mkdir } from "node:fs/promises";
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
import { newLockOwner, type LockOwner } from "./lockOwner";
import {
  createLockFile,
  LOCK_RETRY_MS,
  lockOwnerState,
  readLockFile,
  removeDeadLockByClaim,
  removeOwnLockFile,
} from "./lockFile";

export { withDeleteLock } from "./lockFile";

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

/** Remove a lock whose owner is proven dead, under the exclusive claim lock. */
async function removeDeadLock(path: string): Promise<boolean> {
  return removeDeadLockByClaim(
    path,
    async (found, at) =>
      (await lockOwnerState(at, found.owner)) === "dead"
  );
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
      ? removeOwnLockFile(this.path, held, "Persistence lock").then(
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
      const found = await readLockFile(this.path);
      if (!found) {
        this.unreleased = undefined;
        const id = await createLockFile(this.path, await newLockOwner(), (token) => {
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
      const state = await lockOwnerState(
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
