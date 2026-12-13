import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, rm, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import type { FileHandle } from "node:fs/promises";
import { WorkflowError } from "../../shared/errors";

/**
 * @description Tuning for the cross-process workflow config lock
 * @interface WorkflowConfigLockOptions
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowConfigLockOptions {
  /** Logical lock name; defaults to `config`. */
  key?: string;
  /** Explicit lock-file path; overrides the key-derived default. */
  lockPath?: string;
  /** Maximum time to wait for the lock before failing; defaults to 5s. */
  timeoutMs?: number;
  /** Age after which an existing lock is treated as stale; defaults to 30s. */
  staleMs?: number;
  /** Poll interval while waiting; defaults to 25ms. */
  pollMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_STALE_MS = 30_000;
const DEFAULT_POLL_MS = 25;

const queues = new Map<string, Promise<unknown>>();

function defaultLockPath(key: string): string {
  const digest = createHash("sha256")
    .update(resolve(process.cwd()))
    .digest("hex")
    .slice(0, 16);
  return join(tmpdir(), `harness-workflow-${key}-${digest}.lock`);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((done) => setTimeout(done, ms));
}

interface LockSnapshot {
  content: string;
  mtimeMs: number;
}

interface LockLease {
  handle: FileHandle;
  token: string;
}

async function readSnapshot(path: string): Promise<LockSnapshot | undefined> {
  try {
    const [info, content] = await Promise.all([
      stat(path),
      readFile(path, "utf8"),
    ]);
    return { content, mtimeMs: info.mtimeMs };
  } catch {
    return undefined;
  }
}

function readToken(content: string): string | undefined {
  try {
    const parsed = JSON.parse(content) as { token?: unknown };
    return typeof parsed.token === "string" ? parsed.token : undefined;
  } catch {
    return undefined;
  }
}

async function acquire(
  path: string,
  timeoutMs: number,
  staleMs: number,
  pollMs: number
): Promise<LockLease> {
  await mkdir(dirname(path), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  const token = randomUUID();
  for (;;) {
    try {
      const handle = await open(path, "wx", 0o600);
      await handle.writeFile(
        JSON.stringify({ pid: process.pid, at: Date.now(), token })
      );
      return { handle, token };
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const snapshot = await readSnapshot(path);
      if (
        snapshot &&
        Date.now() - snapshot.mtimeMs >= staleMs &&
        (await readSnapshot(path))?.content === snapshot.content
      ) {
        await rm(path, { force: true }).catch(() => undefined);
        continue;
      }
      if (Date.now() >= deadline) {
        throw new WorkflowError(
          `Timed out waiting for the workflow config lock "${path}"${
            snapshot?.content ? ` (held by ${snapshot.content})` : ""
          }`,
          "WorkflowConfigLockTimeout",
          503
        );
      }
      await sleep(pollMs);
    }
  }
}

async function release(path: string, lease: LockLease): Promise<void> {
  try {
    await lease.handle.close();
  } finally {
    try {
      const content = await readFile(path, "utf8");
      if (readToken(content) === lease.token) {
        await rm(path, { force: true }).catch(() => undefined);
      }
    } catch {
      // The lease file is already gone; nothing to release.
    }
  }
}

/**
 * @description Serialize a workflow config write across processes and calls
 * @summary Combines an in-process promise queue per lock path with an exclusive
 * lock file, so concurrent `WorkflowPreferencesService` writes cannot interleave
 * a read-modify-write cycle even across server processes. The lock file is
 * created with `wx`, records the holder pid/time, is reclaimed when it exceeds
 * `staleMs`, and is released (file removed) in a `finally`. Waiters poll until
 * `timeoutMs`, then fail with a `503` {@link WorkflowError}.
 * @template T The value the guarded operation resolves with.
 * @param {function(): Promise<T>} operation - the critical section to run under the lock.
 * @param {WorkflowConfigLockOptions} [options={}] - lock key, path and timing.
 * @returns {Promise<T>} the operation result.
 * @throws {WorkflowError} with name `WorkflowConfigLockTimeout` when the lock cannot be acquired in time.
 * @function withWorkflowConfigLock
 * @category Plugins
 * @memberOf module:harness-workflow
 * @example
 * ```typescript
 * await withWorkflowConfigLock(async () => {
 *   await preferences.update({ potetoDefault: true });
 * });
 * ```
 */
export async function withWorkflowConfigLock<T>(
  operation: () => Promise<T>,
  options: WorkflowConfigLockOptions = {}
): Promise<T> {
  const key = options.key ?? "config";
  const path = options.lockPath ?? defaultLockPath(key);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const staleMs = options.staleMs ?? DEFAULT_STALE_MS;
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;

  const previous = queues.get(path) ?? Promise.resolve();
  let releaseQueue: () => void = () => undefined;
  const gate = new Promise<void>((done) => {
    releaseQueue = done;
  });
  const queued = previous.then(
    () => gate,
    () => gate
  );
  queues.set(path, queued);

  await previous.catch(() => undefined);
  try {
    const lease = await acquire(path, timeoutMs, staleMs, pollMs);
    try {
      return await operation();
    } finally {
      await release(path, lease);
    }
  } finally {
    releaseQueue();
    if (queues.get(path) === queued) queues.delete(path);
  }
}
