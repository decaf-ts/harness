import "reflect-metadata";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import { HarnessPersistenceLock } from "../../../../src/backend/core/persistence/persistenceLock";

vi.setConfig({ testTimeout: 150000, hookTimeout: 60000 });

const HARNESS_ROOT = resolve(__dirname, "../../../..");
const WORKER_CONFIG = resolve(__dirname, "vitest.worker.config.ts");
const WORKER_TEST = resolve(
  __dirname,
  "persistence-lock-worker.worker.ts"
);
const VITEST_BIN = join(HARNESS_ROOT, "node_modules", "vitest", "vitest.mjs");
const EVENTS = "harness_session_events";
const DISK_BYTES = 1024 * 1024;
/** Runs a command with a small disk of its own mounted at `$DISK`. */
const OWN_DISK = [
  "unshare",
  "-Urm",
  "--kill-child",
  "-f",
  "sh",
  "-c",
  `mount -t tmpfs -o size=${DISK_BYTES} tmpfs "$DISK" && exec "$@"`,
  "sh",
];
/** Runs a command in its own pid namespace, as a container would. */
const UNSHARE = ["-Urpf", "--mount-proc", "--kill-child"];
const CAN_UNSHARE =
  spawnSync("unshare", [...UNSHARE, "true"], { stdio: "ignore" }).status === 0;
const CAN_MOUNT =
  spawnSync(OWN_DISK[0], [...OWN_DISK.slice(1), "true"], {
    stdio: "ignore",
    env: { ...process.env, DISK: "/mnt" },
  }).status === 0;

interface WorkerHandle {
  child: ChildProcess;
  ready: Promise<void>;
  call(command: Record<string, unknown>, timeoutMs?: number): Promise<any>;
  kill(signal?: NodeJS.Signals): Promise<void>;
  stderr: () => string;
}

const workers: WorkerHandle[] = [];
const cleanupDirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  cleanupDirs.push(dir);
  return dir;
}

function startWorker(
  root: string,
  alias: string,
  prefix: string[] = [],
  dataRoot = root
): WorkerHandle {
  const workerId = randomUUID();
  const commandsDir = join(root, "worker-commands");
  mkdirSync(commandsDir, { recursive: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_OPTIONS: "",
    PERSISTENCE_ROOT: dataRoot,
    DISK: dataRoot,
    PERSISTENCE_ALIAS: alias,
    WORKER_COMMANDS_DIR: commandsDir,
    WORKER_ID: workerId,
  };
  delete env.VITEST_WORKER_ID;
  delete env.VITEST_POOL_ID;
  const command = [
    ...prefix,
    process.execPath,
    ...[VITEST_BIN, "run", "--config", WORKER_CONFIG, WORKER_TEST],
  ];
  const child = spawn(
    command[0],
    command.slice(1),
    {
      cwd: HARNESS_ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    }
  );
  let stderr = "";
  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk: string) => {
    stderr += chunk;
  });
  child.stdout?.resume();
  const readyFile = join(commandsDir, `${workerId}.ready`);
  const ready = (async () => {
    const deadline = Date.now() + 90000;
    while (!existsSync(readyFile)) {
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(
          `persistence worker exited before ready (code=${String(child.exitCode)}, signal=${String(child.signalCode)})\n${stderr.slice(-2000)}`
        );
      }
      if (Date.now() > deadline) {
        throw new Error(
          `persistence worker did not become ready\n${stderr.slice(-2000)}`
        );
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 20));
    }
  })();
  let counter = 0;
  const handle: WorkerHandle = {
    child,
    ready,
    stderr: () => stderr,
    call(command, timeoutMs = 20000) {
      const id = `${workerId}-${counter++}`;
      const requestFile = join(commandsDir, `${id}.req.json`);
      const responseFile = join(commandsDir, `${id}.res.json`);
      const temp = join(commandsDir, `.${id}.tmp`);
      writeFileSync(temp, JSON.stringify(command), "utf8");
      renameSync(temp, requestFile);
      return new Promise((resolveCall, rejectCall) => {
        const started = Date.now();
        const poll = setInterval(() => {
          if (existsSync(responseFile)) {
            clearInterval(poll);
            resolveCall(JSON.parse(readFileSync(responseFile, "utf8")));
            return;
          }
          if (child.exitCode !== null || child.signalCode !== null) {
            clearInterval(poll);
            rejectCall(
              new Error(
                `persistence worker exited while running ${String(command.cmd)} (code=${String(child.exitCode)}, signal=${String(child.signalCode)})\n${stderr.slice(-2000)}`
              )
            );
            return;
          }
          if (Date.now() - started > timeoutMs) {
            clearInterval(poll);
            rejectCall(
              new Error(
                `persistence worker command ${String(command.cmd)} timed out`
              )
            );
          }
        }, 10);
      });
    },
    async kill(signal: NodeJS.Signals = "SIGKILL") {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const closed = new Promise<void>((resolveClose) => {
        child.once("close", () => resolveClose());
      });
      try {
        // The Vitest launcher owns the worker process; kill its whole group so
        // the server really dies and leaves its lock behind.
        process.kill(-child.pid!, signal);
      } catch {
        child.kill(signal);
      }
      await closed;
    },
  };
  workers.push(handle);
  return handle;
}

/** Events of a session as they are on disk, whatever a server has cached. */
function eventsOnDisk(root: string, alias: string, sessionId: string): string[] {
  const table = join(root, alias, EVENTS);
  return readdirSync(table)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(join(table, name), "utf8")).record)
    .filter((record) => record.sessionId === sessionId)
    .map((record) => {
      const { payload } = record;
      return (typeof payload === "string" ? JSON.parse(payload) : payload).n;
    });
}

/** Lock file of a table, and the lock this test process takes on it. */
function lockOf(root: string, alias: string, table = EVENTS) {
  const directory = join(root, alias, "locks");
  return {
    file: join(directory, `${table}.lock`),
    lock: new HarnessPersistenceLock(directory),
  };
}

/** Milliseconds until a promise settles, and its error if it failed. */
async function settle(
  work: Promise<unknown>
): Promise<{ ms: number; error?: any }> {
  const started = performance.now();
  const error = await work.then(
    () => undefined,
    (reason: unknown) => reason
  );
  return { ms: performance.now() - started, error };
}

async function waitUntil(
  predicate: () => boolean,
  timeoutMs: number,
  label: string
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await new Promise((resolveWait) => setTimeout(resolveWait, 25));
  }
}

afterEach(async () => {
  while (workers.length) {
    const worker = workers.pop()!;
    await worker.kill("SIGKILL").catch(() => undefined);
  }
  while (cleanupDirs.length) {
    rmSync(cleanupDirs.pop()!, { recursive: true, force: true });
  }
});

describe("integration: persistence lock of a data root used by real server processes", () => {
  test("SIGKILL in the middle of a write leaves a lock the next server reclaims and answers a message", async () => {
    const root = tempDir("harness-persistence-lock-");
    const alias = `lock-recover-${randomUUID()}`;
    const lockPath = join(
      root,
      alias,
      "locks",
      "harness_session_events.lock"
    );
    const crashed = startWorker(root, alias);
    await crashed.ready;
    const held = await crashed.call({ cmd: "holdLock" });
    expect(held).toMatchObject({ ok: true, held: "harness_session_events" });
    expect(existsSync(lockPath)).toBe(true);

    await crashed.kill("SIGKILL");
    expect(existsSync(lockPath)).toBe(true);

    const next = startWorker(root, alias);
    await next.ready;
    const created = await next.call({ cmd: "createSession", title: "recovered" });
    expect(created.ok).toBe(true);
    const appended = await next.call({
      cmd: "append",
      sessionId: created.sessionId,
      n: "hello",
    });
    expect(appended).toMatchObject({ ok: true, seq: 0 });
    const history = await next.call({
      cmd: "history",
      sessionId: created.sessionId,
    });
    expect(history).toMatchObject({ ok: true, events: ["hello"] });
    await waitUntil(() => !existsSync(lockPath), 5000, "leftover lock removal");
  });

  test("two live servers write together without losing an event", async () => {
    const root = tempDir("harness-persistence-lock-");
    const alias = `lock-two-live-${randomUUID()}`;
    const first = startWorker(root, alias);
    const second = startWorker(root, alias);
    await Promise.all([first.ready, second.ready]);
    const created = await first.call({ cmd: "createSession", title: "shared" });
    expect(created.ok).toBe(true);

    const names = Array.from({ length: 10 }, (_, index) => `n${index}`);
    const replies = await Promise.all([
      ...names.map((n, index) =>
        (index % 2 ? first : second).call({
          cmd: "append",
          sessionId: created.sessionId,
          n,
        })
      ),
      ...names.map((n, index) =>
        (index % 2 ? second : first).call({
          cmd: "append",
          sessionId: created.sessionId,
          n: `${n}-b`,
        })
      ),
    ]);
    expect(replies.every((reply) => reply.ok)).toBe(true);
    expect(new Set(replies.map((reply) => reply.seq)).size).toBe(20);

    // The cache of a running server can lag behind what the other one wrote.
    expect(eventsOnDisk(root, alias, created.sessionId).sort()).toEqual(
      names.flatMap((n) => [n, `${n}-b`]).sort()
    );
  });

  test("a stuck live server fails the write with a clear error, and a writer waiting on a server that dies goes on", async () => {
    const root = tempDir("harness-persistence-lock-");
    const alias = `lock-stuck-${randomUUID()}`;
    const waiter = startWorker(root, alias);
    await waiter.ready;
    const created = await waiter.call({ cmd: "createSession", title: "stuck" });
    expect(created.ok).toBe(true);

    const holder = startWorker(root, alias);
    await holder.ready;
    const held = await holder.call({ cmd: "holdLock" });
    expect(held.ok).toBe(true);

    const timedOut = await waiter.call(
      { cmd: "append", sessionId: created.sessionId, n: "blocked" },
      30000
    );
    expect(timedOut.ok).toBe(false);
    expect(timedOut.name).toBe("PersistenceLockTimeoutError");
    expect(timedOut.code).toBe(503);
    const { file } = lockOf(root, alias);
    expect(timedOut.error).toContain(file);
    expect(timedOut.error).toContain("only when no harness server uses");
    expect(existsSync(file)).toBe(true);

    const waiting = waiter.call({
      cmd: "append",
      sessionId: created.sessionId,
      n: "after-death",
    });
    await new Promise((resolveWait) => setTimeout(resolveWait, 700));
    await holder.kill("SIGKILL");
    const answered = await waiting;
    expect(answered.ok).toBe(true);
    const history = await waiter.call({
      cmd: "history",
      sessionId: created.sessionId,
    });
    expect(history.events).toEqual(["after-death"]);
  });

  test("two servers starting together on a leftover lock both answer and keep every event", async () => {
    const root = tempDir("harness-persistence-lock-");
    const alias = `lock-simultaneous-${randomUUID()}`;
    const crashed = startWorker(root, alias);
    await crashed.ready;
    await crashed.call({ cmd: "holdLock" });
    await crashed.call({ cmd: "holdLock", table: "harness_sessions" });
    await crashed.kill("SIGKILL");
    expect(existsSync(lockOf(root, alias).file)).toBe(true);

    const first = startWorker(root, alias);
    const second = startWorker(root, alias);
    await Promise.all([first.ready, second.ready]);

    const [one, two] = await Promise.all([
      first.call({ cmd: "createSession", title: "one" }),
      second.call({ cmd: "createSession", title: "two" }),
    ]);
    expect(one.ok).toBe(true);
    expect(two.ok).toBe(true);

    const [a, b] = await Promise.all([
      first.call({ cmd: "append", sessionId: one.sessionId, n: "a" }),
      second.call({ cmd: "append", sessionId: two.sessionId, n: "b" }),
    ]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    const firstHistory = await first.call({
      cmd: "history",
      sessionId: one.sessionId,
    });
    const secondHistory = await second.call({
      cmd: "history",
      sessionId: two.sessionId,
    });
    expect(firstHistory.events).toEqual(["a"]);
    expect(secondHistory.events).toEqual(["b"]);
  });

  test("two waiting servers reclaim leftover locks without ever entering together", async () => {
    const root = tempDir("harness-persistence-lock-");
    const alias = `lock-reclaim-${randomUUID()}`;
    const tables = Array.from({ length: 60 }, (_, index) => `table${index}`);
    const crashed = startWorker(root, alias);
    const servers = [startWorker(root, alias), startWorker(root, alias)];
    await Promise.all([crashed, ...servers].map((server) => server.ready));
    for (const table of tables) await crashed.call({ cmd: "holdLock", table });

    const entered = servers.map((server) =>
      server.call({ cmd: "enterTables", tables })
    );
    await new Promise((resolveWait) => setTimeout(resolveWait, 300));
    await crashed.kill("SIGKILL");

    for (const reply of await Promise.all(entered)) {
      expect(reply).toEqual({ ok: true, overlaps: [] });
    }
    await waitUntil(
      () => readdirSync(join(root, alias, "locks")).length === 0,
      5000,
      "every lock, claim and temporary file to be gone"
    );
  });

  test("a server keeps its lock when its adapter starts again or closes during a write", async () => {
    const root = tempDir("harness-persistence-lock-");
    const alias = `lock-lifecycle-${randomUUID()}`;
    const { file, lock } = lockOf(root, alias);
    const server = startWorker(root, alias);
    await server.ready;
    await server.call({ cmd: "holdLock" });
    const held = readFileSync(file, "utf8");

    await server.call({ cmd: "initializeAgain" });
    expect(readFileSync(file, "utf8")).toBe(held);

    await server.call({ cmd: "shutdownAdapter" });
    const waiting = settle(lock.acquire(EVENTS));
    await new Promise((resolveWait) => setTimeout(resolveWait, 1000));
    expect(readFileSync(file, "utf8")).toBe(held);

    await server.call({ cmd: "releaseLock", table: EVENTS });
    expect((await waiting).error).toBeUndefined();
    lock.release(EVENTS);
  });

  test("a lock of the previous version is waited for, never removed", async () => {
    const root = tempDir("harness-persistence-lock-");
    const alias = `lock-previous-${randomUUID()}`;
    const { file, lock } = lockOf(root, alias);
    const previous = startWorker(root, alias);
    await previous.ready;
    await previous.call({ cmd: "holdLibraryLock", table: EVENTS });

    const { error } = await settle(lock.acquire(EVENTS));
    expect(error?.constructor?.name).toBe("PersistenceLockTimeoutError");
    expect(existsSync(file)).toBe(true);

    await previous.call({ cmd: "releaseLibraryLock", table: EVENTS });
    expect((await settle(lock.acquire(EVENTS))).error).toBeUndefined();
    // and the previous version waits for ours
    const theirs = previous.call({ cmd: "holdLibraryLock", table: EVENTS });
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
    expect(readFileSync(file, "utf8")).toContain(String(process.pid));
    lock.release(EVENTS);
    expect((await theirs).ok).toBe(true);
  });

  test("writers queued behind a stuck server each fail about 5 s after they arrived", async () => {
    const root = tempDir("harness-persistence-lock-");
    const alias = `lock-queued-${randomUUID()}`;
    const { file, lock } = lockOf(root, alias);
    const holder = startWorker(root, alias);
    await holder.ready;
    await holder.call({ cmd: "holdLock" });

    // the last one arrives while the others wait: it has its own 5 s, not 10
    const results = await Promise.all(
      [0, 0, 0, 2500].map(async (arrives) => {
        await new Promise((resolveWait) => setTimeout(resolveWait, arrives));
        return settle(lock.acquire(EVENTS));
      })
    );
    for (const { ms, error } of results) {
      expect(error?.constructor?.name).toBe("PersistenceLockTimeoutError");
      expect(ms).toBeGreaterThan(4900);
      expect(ms).toBeLessThan(8000);
    }
    await holder.kill("SIGKILL");
    expect((await settle(lock.acquire(EVENTS))).error).toBeUndefined();
    lock.release(EVENTS);
    await waitUntil(() => !existsSync(file), 5000, "the release");
  });

  test("resume compare and swap in two processes loses no update, on a leftover lock", async () => {
    const root = tempDir("harness-persistence-lock-");
    const alias = `lock-cas-${randomUUID()}`;
    const runId = randomUUID();
    const crashed = startWorker(root, alias);
    await crashed.ready;
    const created = await crashed.call({ cmd: "createRun", runId });
    expect(created).toEqual({ ok: true, runId });
    const servers = [startWorker(root, alias), startWorker(root, alias)];
    await Promise.all(servers.map((server) => server.ready));
    await crashed.call({ cmd: "holdLock", table: "harness_workflow_runs" });

    const count = 150;
    const added = servers.map((server) =>
      server.call({ cmd: "addTokens", runId, count }, 60000)
    );
    await new Promise((resolveWait) => setTimeout(resolveWait, 300));
    await crashed.kill("SIGKILL");
    const replies = await Promise.all(added);
    expect(replies.map((reply) => reply.error)).toEqual([undefined, undefined]);

    expect(replies.map((reply) => reply.won)).toEqual([count, count]);
    // the server that ended last read the final count from the disk
    expect(Math.max(...replies.map((reply) => reply.tokens))).toBe(2 * count);
  });

  // Skipped where the system lets no user mount a disk of its own (`unshare`).
  test.skipIf(!CAN_MOUNT)(
    "on a full disk a delete goes on and frees space, and a write fails with the cause",
    async () => {
      const root = tempDir("harness-persistence-lock-");
      const disk = tempDir("harness-persistence-disk-");
      const alias = `lock-full-${randomUUID()}`;
      const runId = randomUUID();
      const server = startWorker(root, alias, OWN_DISK, disk);
      await server.ready;
      expect((await server.call({ cmd: "createRun", runId })).ok).toBe(true);
      const filled = await server.call({ cmd: "fillDisk", bytes: DISK_BYTES });
      expect(filled.full).toBe("ENOSPC");

      const refused = await server.call({ cmd: "createRun", runId: randomUUID() });
      expect(refused.name).toBe("PersistenceLockError");
      expect(refused.error).toContain("harness_workflow_runs.lock");
      expect(refused.error).toContain("ENOSPC");

      const deleted = await server.call({ cmd: "deleteRun", runId });
      expect(deleted).toMatchObject({ ok: true, left: false });
      // the space it freed is enough for a lock with its owner
      const again = await server.call({ cmd: "holdLock" });
      expect(again).toMatchObject({ ok: true });
    }
  );

  // Skipped where the system lets no user create a pid namespace (`unshare`).
  test.skipIf(!CAN_UNSHARE)(
    "a server in another pid namespace is never judged by its process id",
    async () => {
      const root = tempDir("harness-persistence-lock-");
      const alias = `lock-namespace-${randomUUID()}`;
      const { file, lock } = lockOf(root, alias);
      const container = startWorker(root, alias, ["unshare", ...UNSHARE]);
      await container.ready;
      await container.call({ cmd: "holdLock" });
      const held = readFileSync(file, "utf8");

      const { error } = await settle(lock.acquire(EVENTS));
      expect(error?.constructor?.name).toBe("PersistenceLockTimeoutError");
      expect(readFileSync(file, "utf8")).toBe(held);

      await container.call({ cmd: "releaseLock", table: EVENTS });
      expect((await settle(lock.acquire(EVENTS))).error).toBeUndefined();
      const ours = readFileSync(file, "utf8");
      const refused = await container.call({ cmd: "holdLock" });
      expect(refused.name).toBe("PersistenceLockTimeoutError");
      expect(readFileSync(file, "utf8")).toBe(ours);
      lock.release(EVENTS);
    }
  );
});
