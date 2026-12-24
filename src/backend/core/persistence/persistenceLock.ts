import { randomUUID } from "node:crypto";
import { open, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { Logging } from "@decaf-ts/logging";
import { Lock, MultiLock } from "@decaf-ts/transactional-decorators";
import { PersistenceLockTimeoutError } from "../../../shared/errors";
import {
  otherServerPeers,
  registerServerPresence,
  unregisterServerPresence,
  type ServerPeers,
} from "./serverPresence";

const log = Logging.for("HarnessPersistenceLock");

/**
 * Maximum time a writer waits for a table lock held by another live server
 * @summary One adapter write holds the lock for milliseconds. Five seconds
 * without the file being released means the holder is stuck; failing with a
 * clear error keeps the request from hanging forever. Fixed on purpose: a
 * setting would let a deployment hide a stuck server.
 * @const PERSISTENCE_LOCK_WAIT_MS
 * @category Persistence
 */
export const PERSISTENCE_LOCK_WAIT_MS = 5_000;

const LOCK_RETRY_MS = 25;

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * @description Per-table filesystem lock that can reclaim locks of dead servers
 * @summary Mirrors the library lock file protocol (`O_EXCL` create, unlink on
 * release) but decides whether an existing lock is a leftover from the live
 * server records of the same data root. A lock is removed only when no other
 * live server of the root exists; another host or an unverifiable record keeps
 * it in place. Waiting past {@link PERSISTENCE_LOCK_WAIT_MS} raises
 * {@link PersistenceLockTimeoutError}.
 * @class PersistenceTableLock
 * @category Persistence
 */
class PersistenceTableLock extends Lock {
  private held = false;

  constructor(
    private readonly path: string,
    private readonly name: string,
    private readonly owner: HarnessPersistenceLock
  ) {
    super();
  }

  /**
   * @description Queue behind in-process writers and take the cross-process lock file
   * @param {...any} args - contextual arguments forwarded to the local queue.
   * @return {Promise<void>} resolves once the lock file is created.
   * @throws {PersistenceLockTimeoutError} when a live peer keeps the lock past the wait limit.
   */
  override async acquire(...args: any[]): Promise<void> {
    await super.acquire(...args);
    try {
      await this.takeLock();
    } catch (error) {
      super.release();
      throw error;
    }
  }

  /**
   * @description Remove the lock file and hand the local queue to the next writer
   * @param {...any} args - contextual arguments forwarded to the local queue.
   * @return {void}
   */
  override release(...args: any[]): void {
    void this.releaseLockFile().finally(() => super.release(...args));
  }

  private async takeLock(): Promise<void> {
    const deadline = Date.now() + PERSISTENCE_LOCK_WAIT_MS;
    let warnedForeign = false;
    for (;;) {
      await this.owner.ensurePresent();
      try {
        const handle = await open(this.path, "wx");
        await handle.close();
        this.held = true;
        return;
      } catch (error: unknown) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== "EEXIST") throw error;
      }
      const peers = await this.owner.peers();
      if (peers.live.length === 0 && peers.foreign.length === 0) {
        // No other live server of this data root exists, so no one can be
        // holding the lock: the file is a leftover of a stopped server.
        await rm(this.path, { force: true });
        continue;
      }
      if (peers.foreign.length && !warnedForeign) {
        warnedForeign = true;
        log.warn(
          `Keeping persistence lock "${this.path}" in doubt: another server of this data root is on another host or cannot be verified`,
          {
            peers: peers.foreign.map((peer) => ({
              pid: peer.pid,
              host: peer.host,
            })),
          }
        );
      }
      if (Date.now() >= deadline) {
        log.warn(
          `Persistence lock "${this.path}" was not released within ${PERSISTENCE_LOCK_WAIT_MS}ms`,
          {
            peers: [...peers.live, ...peers.foreign].map((peer) => ({
              pid: peer.pid,
              host: peer.host,
            })),
          }
        );
        throw new PersistenceLockTimeoutError(
          `Timed out after ${PERSISTENCE_LOCK_WAIT_MS}ms waiting for persistence lock "${this.name}" at ${this.path}: another live harness server uses this data root and has not released it`
        );
      }
      await delay(LOCK_RETRY_MS);
    }
  }

  private async releaseLockFile(): Promise<void> {
    if (!this.held) return;
    this.held = false;
    await rm(this.path, { force: true }).catch(() => undefined);
  }
}

/**
 * @description Cross-process lock set of one persistence data root with a live-server registry
 * @summary Replaces the library `FilesystemMultiLock` for harness adapters. Each
 * instance registers its process (pid, process start time, host) in the data
 * root's lock directory, sweeps leftover locks owned by no live server at boot,
 * and lets a waiting writer reclaim a lock once the server that held it died.
 * @class HarnessPersistenceLock
 * @category Persistence
 */
export class HarnessPersistenceLock extends MultiLock {
  private readonly token = randomUUID();
  private present?: Promise<void>;
  private stopped = false;

  constructor(private readonly lockDir: string) {
    super();
  }

  /**
   * @description Register this server in the data root and remove leftover locks of dead servers
   * @summary Leftover locks are removed only when no other live server of the
   * root is registered and no server of another host (or an unverifiable
   * record) exists; otherwise they stay, with a warning.
   * @return {Promise<void>} resolves once the server is registered and the sweep ran.
   */
  async start(): Promise<void> {
    this.stopped = false;
    await this.ensurePresent();
    await this.removeLeftoverLocks();
  }

  /**
   * @description Remove this server's live record
   * @return {Promise<void>} resolves once the record is gone.
   */
  async stop(): Promise<void> {
    this.stopped = true;
    this.present = undefined;
    await unregisterServerPresence(this.lockDir, this.token);
  }

  /**
   * @description Ensure this server is visible to other processes of the data root
   * @return {Promise<void>} resolves once the presence record is written.
   */
  async ensurePresent(): Promise<void> {
    if (this.stopped) return;
    if (!this.present) {
      this.present = registerServerPresence(this.lockDir, this.token).catch(
        (error) => {
          this.present = undefined;
          throw error;
        }
      );
    }
    await this.present;
  }

  /**
   * @description Other server records found for this data root
   * @return {Promise<ServerPeers>} live and foreign peers.
   */
  async peers(): Promise<ServerPeers> {
    return otherServerPeers(this.lockDir, this.token);
  }

  /**
   * @description Get or create the lock of one table
   * @param {string} name - the table name.
   * @return {Promise<Lock>} the table lock.
   */
  protected override async lockFor(name: string): Promise<Lock> {
    await this.lock.acquire();
    try {
      if (!this.locks[name]) {
        this.locks[name] = new PersistenceTableLock(
          join(this.lockDir, `${encodeURIComponent(name)}.lock`),
          name,
          this
        );
      }
      return this.locks[name];
    } finally {
      this.lock.release();
    }
  }

  private async removeLeftoverLocks(): Promise<void> {
    const peers = await this.peers();
    if (peers.foreign.length) {
      log.warn(
        `Keeping leftover locks in "${this.lockDir}" in doubt: another server of this data root is on another host or cannot be verified`,
        {
          peers: peers.foreign.map((peer) => ({
            pid: peer.pid,
            host: peer.host,
          })),
        }
      );
      return;
    }
    if (peers.live.length) return;
    const names = await readdir(this.lockDir).catch(() => [] as string[]);
    for (const name of names) {
      if (!name.endsWith(".lock")) continue;
      await rm(join(this.lockDir, name), { force: true }).catch(
        () => undefined
      );
      log.info(
        `Removed leftover persistence lock "${name}" in "${this.lockDir}": no live server of this data root remains`
      );
    }
  }
}
