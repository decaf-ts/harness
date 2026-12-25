import { link, lstat, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { Logging } from "@decaf-ts/logging";
import { Lock, MultiLock } from "@decaf-ts/transactional-decorators";
import { PersistenceLockTimeoutError } from "../../../shared/errors";
import {
  newLockOwner,
  ownerState,
  parseLockOwner,
  type LockOwner,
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

const LOCK_RETRY_MS = 25;

/** A lock file as found: `id` tells one lock from the next at the same path. */
interface FoundLock {
  id: string;
  owner?: LockOwner;
}

/** Read a lock file; `undefined` only when there is none. */
async function readLock(path: string): Promise<FoundLock | undefined> {
  try {
    const { ino, mtimeNs } = await lstat(path, { bigint: true });
    const owner = parseLockOwner(await readFile(path, "utf8").catch(() => ""));
    return { id: owner?.token ?? `${ino}:${mtimeNs}`, owner };
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * Create a lock file with its owner inside, in one step: the record is written
 * beside it and hard linked into place, which fails when the lock exists.
 */
async function createLock(path: string, owner: LockOwner): Promise<boolean> {
  const temp = `${path}.${owner.token}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(owner), { flag: "wx" });
    await link(temp, path);
    return true;
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    // A network file system can create the link and still answer EEXIST.
    return (await readLock(path))?.owner?.token === owner.token;
  } finally {
    await rm(temp, { force: true });
  }
}

/** Remove a lock file, only while it still carries the given token. */
async function removeOwnLock(path: string, token: string): Promise<void> {
  try {
    const found = await readLock(path);
    if (found?.owner?.token === token) await rm(path, { force: true });
    else log.warn(`Persistence lock "${path}" was no longer ours at release`);
  } catch (error: unknown) {
    log.warn(`Could not release persistence lock "${path}": ${String(error)}`);
  }
}

/**
 * Remove a lock whose owner is proven dead. The removal runs under an exclusive
 * claim, and the owner is read and judged again under it, so a lock that another
 * waiter took meanwhile is never removed. The claim is a lock file with an owner
 * too: one left by a dead process is removed by this same rule.
 */
async function removeDeadLock(path: string): Promise<boolean> {
  const isDead = async (owner?: LockOwner): Promise<boolean> =>
    !!owner && (await ownerState(owner)) === "dead";
  if (!(await isDead((await readLock(path))?.owner))) return false;
  const claim = `${path}.claim`;
  const claimant = await newLockOwner();
  if (!(await createLock(claim, claimant))) {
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
    await removeOwnLock(claim, claimant.token);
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
 * writers of this process does not count.
 * @class PersistenceTableLock
 * @category Persistence
 */
class PersistenceTableLock extends Lock {
  private token?: string;
  private blocked?: { by: string; since: number };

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
   * @throws {PersistenceLockTimeoutError} when the same lock file stays past the limit.
   */
  override async acquire(...args: any[]): Promise<void> {
    const arrived = performance.now();
    await super.acquire(...args);
    try {
      this.token = await this.takeLock(arrived);
    } catch (error: unknown) {
      super.release();
      throw error;
    }
  }

  /**
   * @description Remove the lock file, when still ours, and call the next writer
   * @param {...any} args - contextual arguments forwarded to the local queue.
   * @return {void}
   */
  override release(...args: any[]): void {
    const token = this.token;
    this.token = undefined;
    void (token ? removeOwnLock(this.path, token) : Promise.resolve()).finally(
      () => super.release(...args)
    );
  }

  private async takeLock(arrived: number): Promise<string> {
    await mkdir(dirname(this.path), { recursive: true });
    let aliveId: string | undefined;
    for (;;) {
      const found = await readLock(this.path);
      if (!found) {
        const owner = await newLockOwner();
        if (!(await createLock(this.path, owner))) continue;
        this.blocked = undefined;
        return owner.token;
      }
      const state = found.owner
        ? await ownerState(found.owner, found.id === aliveId)
        : "unknown";
      if (state === "alive") aliveId = found.id;
      if (state === "dead" && (await removeDeadLock(this.path))) continue;
      // A holder that dies gives its lock a new limit: it is about to go.
      const by = `${found.id} ${state}`;
      if (this.blocked?.by !== by) {
        this.blocked = { by, since: performance.now() };
      }
      const since = Math.max(this.blocked.since, arrived);
      if (performance.now() - since >= PERSISTENCE_LOCK_WAIT_MS) {
        throw this.timeout(found.owner, state);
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
      "only when no harness server uses this data folder, on this or any other machine or container";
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
