import "reflect-metadata";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.setConfig({ testTimeout: 150000, hookTimeout: 60000 });

const HARNESS_ROOT = resolve(__dirname, "../../../..");
const WORKER_CONFIG = resolve(__dirname, "vitest.worker.config.ts");
const WORKER_TEST = resolve(
  __dirname,
  "persistence-lock-worker.worker.ts"
);
const VITEST_BIN = join(HARNESS_ROOT, "node_modules", "vitest", "vitest.mjs");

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

function startWorker(root: string, alias: string): WorkerHandle {
  const workerId = randomUUID();
  const commandsDir = join(root, "worker-commands");
  mkdirSync(commandsDir, { recursive: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_OPTIONS: "",
    PERSISTENCE_ROOT: root,
    PERSISTENCE_ALIAS: alias,
    WORKER_COMMANDS_DIR: commandsDir,
    WORKER_ID: workerId,
  };
  delete env.VITEST_WORKER_ID;
  delete env.VITEST_POOL_ID;
  const child = spawn(
    process.execPath,
    [VITEST_BIN, "run", "--config", WORKER_CONFIG, WORKER_TEST],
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
        // the server really dies and leaves its lock and presence behind.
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

    const history = await second.call({
      cmd: "history",
      sessionId: created.sessionId,
    });
    expect(history.ok).toBe(true);
    expect(history.events).toHaveLength(20);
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
    expect(timedOut.error).toContain("harness_session_events");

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

  test("two servers starting together both answer and keep every event", async () => {
    const root = tempDir("harness-persistence-lock-");
    const alias = `lock-simultaneous-${randomUUID()}`;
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
});
