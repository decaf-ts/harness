import { spawn, type ChildProcess } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import {
  newLockOwner,
  ownerState,
  psStartTime,
  type LockOwner,
} from "../../../../src/backend/core/persistence/lockOwner";
import { HarnessPersistenceLock } from "../../../../src/backend/core/persistence/persistenceLock";
import { PersistenceLockTimeoutError } from "../../../../src/shared/errors";

vi.setConfig({ testTimeout: 60000 });

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

describe("integration: the owner written in a persistence lock", () => {
  const root = mkdtempSync(join(tmpdir(), "harness-lock-owner-"));
  let live: ChildProcess;
  let deadPid: number;
  let me: LockOwner;
  let folders = 0;

  beforeAll(async () => {
    live = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"]);
    const ended = spawn(process.execPath, ["-e", ""]);
    deadPid = ended.pid!;
    await new Promise((resolve) => ended.once("close", resolve));
    me = await newLockOwner();
  });

  afterAll(() => {
    live.kill("SIGKILL");
    rmSync(root, { recursive: true, force: true });
  });

  function locks() {
    const directory = join(root, `locks${folders++}`);
    mkdirSync(directory);
    return {
      directory,
      lock: new HarnessPersistenceLock(directory),
      file: (table: string) => join(directory, `${table}.lock`),
    };
  }

  const record = (fields: Partial<LockOwner>) =>
    JSON.stringify({ ...me, token: "another-token", ...fields });

  test("the lock file carries its complete owner and is gone after the release", async () => {
    const { lock, file, directory } = locks();
    await lock.acquire("t");
    const owner = JSON.parse(readFileSync(file("t"), "utf8"));
    expect(owner).toEqual({ ...me, token: expect.any(String) });
    expect(owner.token).not.toBe(me.token);
    expect(readdirSync(directory)).toEqual(["t.lock"]);
    lock.release("t");
    await vi.waitFor(() => expect(readdirSync(directory)).toEqual([]));
  });

  test("a dead process, or its id used again by a later process, gives the lock up", async () => {
    const { lock, file } = locks();
    writeFileSync(file("dead"), record({ pid: deadPid }));
    writeFileSync(file("reused"), record({ pid: live.pid, startedAt: "1" }));
    const started = performance.now();
    await Promise.all([lock.acquire("dead"), lock.acquire("reused")]);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(readFileSync(file("dead"), "utf8")).toContain(`"pid":${process.pid}`);
    lock.release("dead");
    lock.release("reused");
  });

  test("a claim left by dead processes does not keep a leftover lock", async () => {
    const { lock, file, directory } = locks();
    const dead = record({ pid: deadPid });
    writeFileSync(file("t"), dead);
    writeFileSync(`${file("t")}.claim`, dead);
    writeFileSync(`${file("t")}.claim.claim`, dead);
    await lock.acquire("t");
    expect(readdirSync(directory)).toEqual(["t.lock"]);
    lock.release("t");
  });

  test("in doubt the lock stays and the write fails with the way out", async () => {
    const { lock, file } = locks();
    const contents: Record<string, string> = {
      empty: "",
      truncated: record({ pid: deadPid }).slice(0, 60),
      malformed: record({ pid: "1" as unknown as number }),
      group: record({ pid: 0 }),
      host: record({ pid: deadPid, host: "another-host" }),
      boot: record({ pid: deadPid, bootId: "another-boot", machine: "other" }),
      noBoot: record({ pid: deadPid, bootId: "" }),
      noNamespace: record({ pid: deadPid, pidNamespace: "" }),
      namespace: record({ pid: deadPid, pidNamespace: "pid:[1]" }),
      noStart: record({ pid: live.pid, startedAt: "" }),
      claimed: record({ pid: deadPid }),
    };
    for (const [table, content] of Object.entries(contents)) {
      writeFileSync(file(table), content);
    }
    // another live server is about to remove this one
    writeFileSync(`${file("claimed")}.claim`, record({}));
    // root reads every file
    if (process.getuid?.() !== 0) {
      contents.unreadable = record({ pid: deadPid });
      writeFileSync(file("unreadable"), contents.unreadable);
      chmodSync(file("unreadable"), 0o000);
    }

    await Promise.all(
      Object.keys(contents).map(async (table) => {
        const error = await lock.acquire(table).then(
          () => undefined,
          (reason: unknown) => reason
        );
        expect(error, table).toBeInstanceOf(PersistenceLockTimeoutError);
        expect((error as Error).message, table).toContain(file(table));
        expect((error as Error).message, table).toContain(
          "only when no harness server uses this data folder"
        );
      })
    );
    if (contents.unreadable) chmodSync(file("unreadable"), 0o600);
    for (const [table, content] of Object.entries(contents)) {
      expect(readFileSync(file(table), "utf8"), table).toBe(content);
    }

    // removed by hand, as the error says
    rmSync(file("empty"));
    await lock.acquire("empty");
    lock.release("empty");
  });

  test("the release leaves a lock that was taken over", async () => {
    const { lock, file } = locks();
    await lock.acquire("t");
    const theirs = record({});
    writeFileSync(file("t"), theirs);
    lock.release("t");
    await delay(300);
    expect(readFileSync(file("t"), "utf8")).toBe(theirs);
  });

  test.each([
    ["of another waiter", () => record({ token: "the-faster-waiter" })],
    ["that names no owner", () => ""],
  ])("a lock %s that appears just before the removal is kept", async (_, content) => {
    const { lock, file } = locks();
    writeFileSync(file("t"), record({ pid: deadPid }));
    const theirs = content();
    const kill = process.kill.bind(process);
    let probes = 0;
    const probe = vi.spyOn(process, "kill").mockImplementation((pid, signal) => {
      // the first look finds it dead; during the second one it changes hands
      if (pid === deadPid && ++probes === 2) writeFileSync(file("t"), theirs);
      return kill(pid, signal);
    });
    try {
      const waiting = lock.acquire("t");
      await delay(500);
      expect(probes).toBe(2);
      expect(readFileSync(file("t"), "utf8")).toBe(theirs);
      rmSync(file("t"));
      await waiting;
      lock.release("t");
    } finally {
      probe.mockRestore();
    }
  });

  test("a long queue of healthy writers never fails, also with a second server on the table", async () => {
    const { directory, lock, file } = locks();
    const other = new HarnessPersistenceLock(directory);
    const started = performance.now();
    let queued = 7;
    await Promise.all([
      ...Array.from({ length: queued }, async () => {
        await lock.acquire("t");
        await delay(900);
        lock.release("t");
        queued -= 1;
      }),
      (async () => {
        while (queued) {
          await other.acquire("t");
          await delay(200);
          other.release("t");
          await delay(10);
        }
      })(),
    ]);
    expect(performance.now() - started).toBeGreaterThan(6000);
    await vi.waitFor(() => expect(existsSync(file("t"))).toBe(false));
  });

  test("the wait behind other servers starts again after an acquisition", async () => {
    const { lock, file } = locks();
    const theirs = record({ host: "another-host" });
    writeFileSync(file("t"), theirs);
    let now = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    const advance = setInterval(() => {
      now += 250;
      try {
        if (readFileSync(file("t"), "utf8").includes('"another-host"')) {
          writeFileSync(file("t"), record({ host: "another-host", token: `theirs-${now}` }));
        }
      } catch {
        // the lock is ours or being handed over
      }
    }, 5);
    let second: "pending" | "ok" | "failed" = "pending";
    try {
      const first = lock.acquire("t");
      void lock.acquire("t").then(
        () => (second = "ok"),
        () => (second = "failed")
      );
      await vi.waitFor(() => expect(now).toBeGreaterThanOrEqual(40000), { timeout: 20000 });
      rmSync(file("t"));
      await first;
      // another server takes the lock while the next writer of this process waits
      writeFileSync(file("t"), theirs);
      lock.release("t");
      await vi.waitFor(() => expect(now).toBeGreaterThanOrEqual(60000), { timeout: 20000 });
      await delay(150);
      expect(second).toBe("pending");
      rmSync(file("t"));
      await vi.waitFor(() => expect(second).toBe("ok"), { timeout: 20000 });
    } finally {
      clearInterval(advance);
      clock.mockRestore();
    }
    lock.release("t");
  });

  test("a process that ended and waits to be reaped is dead", async (context) => {
    if (process.platform !== "linux") return context.skip("reads /proc");
    // The shell starts a child and becomes a program that never reaps it.
    const parent = spawn("sh", ["-c", "sleep 0.3 & echo $!; exec sleep 30"]);
    try {
      const pid = await new Promise<number>((resolve) =>
        parent.stdout.once("data", (data) => resolve(Number(String(data))))
      );
      const stat = () => readFileSync(`/proc/${pid}/stat`, "utf8");
      const startedAt = stat().split(") ")[1].split(" ")[19];
      const owner = { ...me, pid, startedAt };
      expect(await ownerState(owner)).toBe("alive");
      await vi.waitFor(() => expect(stat()).toContain(") Z "), 5000);
      expect(await ownerState(owner)).toBe("dead");
    } finally {
      parent.kill("SIGKILL");
    }
  });

  test("the start time read with ps is the same in every locale and time zone", async (context) => {
    const usual = await psStartTime(live.pid!);
    if (!usual) return context.skip("no ps with lstart on this system");
    vi.stubEnv("TZ", "Asia/Tokyo");
    vi.stubEnv("LC_ALL", "pt_BR.UTF-8");
    vi.stubEnv("LC_TIME", "pt_BR.UTF-8");
    try {
      expect(await psStartTime(live.pid!)).toBe(usual);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
