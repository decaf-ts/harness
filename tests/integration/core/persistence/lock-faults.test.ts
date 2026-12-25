import { spawn, type ChildProcess } from "node:child_process";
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
import type * as FsPromises from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

// Answers of a system this machine is not: each test replaces the calls it
// needs, the others reach the real file system.
const faults = vi.hoisted(() => ({
  fs: {} as Record<string, (real: any, ...args: any[]) => unknown>,
  execFile: undefined as
    | undefined
    | ((file: string, args: string[]) => Promise<string>),
}));

vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof FsPromises>();
  const wrapped: Record<string, unknown> = { ...real };
  for (const name of ["link", "open", "readFile", "readlink", "rm", "statfs", "writeFile"]) {
    const call = (real as Record<string, any>)[name];
    wrapped[name] = (...args: unknown[]) =>
      faults.fs[name] ? faults.fs[name](call, ...args) : call(...args);
  }
  return wrapped;
});

vi.mock("node:child_process", async (original) => {
  const real = await original<Record<string, any>>();
  const { promisify } = await import("node:util");
  const execFile = (...args: unknown[]) => real.execFile(...args);
  Object.defineProperty(execFile, promisify.custom, {
    value: async (file: string, args: string[], options: unknown) =>
      faults.execFile
        ? { stdout: await faults.execFile(file, args), stderr: "" }
        : promisify(real.execFile as any)(file, args, options),
  });
  return { ...real, execFile };
});

vi.setConfig({ testTimeout: 30000 });

const PERSISTENCE = "../../../../src/backend/core/persistence";
const INITIAL = "pid:[4026531836]";
const MACHINE = "0123456789abcdef0123456789abcdef";
const PLATFORM = process.platform;
const failure = (code: string) => Object.assign(new Error(code), { code });

describe("integration: a persistence lock on systems and disks this machine is not", () => {
  const root = mkdtempSync(join(tmpdir(), "harness-lock-faults-"));
  let live: ChildProcess;
  let folders = 0;
  let file: string;
  let directory: string;

  beforeAll(() => {
    live = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"]);
  });

  afterAll(() => {
    live.kill("SIGKILL");
    rmSync(root, { recursive: true, force: true });
  });

  beforeEach(() => {
    directory = join(root, `locks${folders++}`);
    mkdirSync(directory);
    file = join(directory, "t.lock");
  });

  afterEach(() => {
    faults.fs = {};
    faults.execFile = undefined;
    vi.restoreAllMocks();
    Object.defineProperty(process, "platform", { value: PLATFORM });
  });

  /** The modules as a process that starts now loads them. */
  async function startProcess(platform: string = PLATFORM) {
    Object.defineProperty(process, "platform", { value: platform });
    vi.resetModules();
    const owner = await import(`${PERSISTENCE}/lockOwner.ts`);
    const { HarnessPersistenceLock, withDeleteLock } = await import(
      `${PERSISTENCE}/persistenceLock.ts`
    );
    return {
      ...(owner as typeof import("../../../../src/backend/core/persistence/lockOwner")),
      withDeleteLock,
      lock: new HarnessPersistenceLock(directory) as {
        acquire(name: string): Promise<void>;
        release(name: string): void;
      },
    };
  }

  /** The error of a failed acquisition. */
  const refusal = (work: Promise<unknown>): Promise<any> =>
    work.then(
      () => undefined,
      (error: unknown) => error
    );

  /** Answer some files or links, and read the others. */
  const answer =
    (values: Record<string, string | undefined>) =>
    (real: any, path: string, ...rest: unknown[]) => {
      if (!(path in values)) return real(path, ...rest);
      const value = values[path];
      return value === undefined
        ? Promise.reject(failure("ENOENT"))
        : Promise.resolve(value);
    };

  test.each(["EPERM", "ENOTSUP", "ENOSYS", "EOPNOTSUPP"])(
    "without hard links (%s) the lock is written in place and still excludes",
    async (code) => {
      faults.fs.link = () => Promise.reject(failure(code));
      const { lock } = await startProcess();
      const other = await startProcess();
      await lock.acquire("t");
      expect(JSON.parse(readFileSync(file, "utf8")).pid).toBe(process.pid);
      expect(readdirSync(directory)).toEqual(["t.lock"]);
      let entered = false;
      const waiting = other.lock.acquire("t").then(() => (entered = true));
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(entered).toBe(false);
      lock.release("t");
      await waiting;
      other.lock.release("t");
      await vi.waitFor(() => expect(readdirSync(directory)).toEqual([]));
    }
  );

  test("a lock written in place never replaces one that appears just before", async () => {
    faults.fs.link = () => Promise.reject(failure("EPERM"));
    const { lock, newLockOwner } = await startProcess();
    const theirs = JSON.stringify(await newLockOwner());
    faults.fs.open = (real, ...args) => {
      faults.fs.open = (again, ...rest) => again(...rest);
      writeFileSync(file, theirs);
      return real(...args);
    };
    const waiting = lock.acquire("t");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(readFileSync(file, "utf8")).toBe(theirs);
    rmSync(file);
    await waiting;
    lock.release("t");
  });

  test("a lock written in place that fails halfway is not left behind", async () => {
    faults.fs.link = () => Promise.reject(failure("EPERM"));
    faults.fs.open = async (real, path, ...rest) => {
      const handle = await real(path, ...rest);
      handle.writeFile = () => Promise.reject(failure("EIO"));
      return handle;
    };
    const { lock } = await startProcess();
    const error = await refusal(lock.acquire("t"));
    expect(error.constructor.name).toBe("PersistenceLockError");
    expect(error.message).toContain("EIO");
    expect(readdirSync(directory)).toEqual([]);
  });

  test("a failure of the file system is an error that names the file and the cause", async () => {
    faults.fs.writeFile = () => Promise.reject(failure("EACCES"));
    const { lock } = await startProcess();
    const error = await refusal(lock.acquire("t"));
    expect(error.constructor.name).toBe("PersistenceLockError");
    expect(error.message).toContain(file);
    expect(error.message).toContain("EACCES");
    // and the next writer of this process is not blocked
    faults.fs = {};
    await lock.acquire("t");
    lock.release("t");
  });

  test("with hard links the lock file is never written in place", async () => {
    const written: string[] = [];
    const note = (real: any, path: string, ...rest: unknown[]) => {
      written.push(path);
      return real(path, ...rest);
    };
    faults.fs.writeFile = note;
    faults.fs.open = note;
    const { lock } = await startProcess();
    await lock.acquire("t");
    expect(JSON.parse(readFileSync(file, "utf8")).pid).toBe(process.pid);
    expect(written).toHaveLength(1);
    expect(written).not.toContain(file);
    lock.release("t");
  });

  test("a release whose read fails once still removes its own lock", async () => {
    const { lock } = await startProcess();
    await lock.acquire("t");
    let failed = false;
    faults.fs.readFile = (real, path, ...rest) => {
      if (path === file && !failed) {
        failed = true;
        return Promise.reject(failure("EMFILE"));
      }
      return real(path, ...rest);
    };
    lock.release("t");
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
    expect(failed).toBe(true);
  });

  test("a release whose read always fails leaves the lock file", async () => {
    const { lock } = await startProcess();
    await lock.acquire("t");
    faults.fs.readFile = () => Promise.reject(failure("EMFILE"));
    lock.release("t");
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(existsSync(file)).toBe(true);
    expect(JSON.parse(readFileSync(file, "utf8")).pid).toBe(process.pid);
  });

  test("a release whose read fails nine times still removes its own lock", async () => {
    const { lock } = await startProcess();
    await lock.acquire("t");
    let failed = 0;
    faults.fs.readFile = (real, path, ...rest) => {
      if (path === file && failed < 9) {
        failed += 1;
        return Promise.reject(failure("EMFILE"));
      }
      return real(path, ...rest);
    };
    lock.release("t");
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
    expect(failed).toBe(9);
  });

  test("a lock whose release could not read the file is taken again without waiting", async () => {
    const { lock } = await startProcess();
    await lock.acquire("t");
    faults.fs.readFile = () => Promise.reject(failure("EMFILE"));
    lock.release("t");
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(existsSync(file)).toBe(true);
    faults.fs = {};
    const started = performance.now();
    await lock.acquire("t");
    expect(performance.now() - started).toBeLessThan(1000);
    expect(JSON.parse(readFileSync(file, "utf8")).pid).toBe(process.pid);
    lock.release("t");
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
  });

  test("a link that answered EEXIST keeps its lock when the read right after fails", async () => {
    faults.fs.link = async (real, ...paths) => {
      await real(...paths);
      throw failure("EEXIST");
    };
    let failed = 0;
    faults.fs.readFile = (real, path, ...rest) => {
      if (path === file && failed < 2) {
        failed += 1;
        return Promise.reject(failure("EMFILE"));
      }
      return real(path, ...rest);
    };
    const { lock } = await startProcess();
    const started = performance.now();
    await lock.acquire("t");
    expect(performance.now() - started).toBeLessThan(1000);
    lock.release("t");
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
  });

  test("a link that answered EEXIST recovers when the read fault outlasts the retry window", async () => {
    faults.fs.link = async (real, ...paths) => {
      await real(...paths);
      throw failure("EEXIST");
    };
    const began = Date.now();
    faults.fs.readFile = (real, path, ...rest) => {
      if (path === file && Date.now() - began < 400)
        return Promise.reject(failure("EMFILE"));
      return real(path, ...rest);
    };
    const { lock } = await startProcess();
    const started = performance.now();
    await lock.acquire("t");
    const waited = performance.now() - started;
    expect(waited).toBeGreaterThanOrEqual(350);
    expect(waited).toBeLessThan(2000);
    expect(JSON.parse(readFileSync(file, "utf8")).pid).toBe(process.pid);
    faults.fs = {};
    lock.release("t");
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
  });

  test("an in-place delete lock retries the token read after its write fails", async () => {
    faults.fs.writeFile = () => Promise.reject(failure("ENOSPC"));
    faults.fs.open = async (real, path, ...rest) => {
      const handle = await real(path, ...rest);
      const write = handle.writeFile.bind(handle);
      handle.writeFile = async (data: unknown, ...options: unknown[]) => {
        await write(data, ...options);
        throw failure("ENOSPC");
      };
      return handle;
    };
    let failed = 0;
    const readFault = (real: any, path: string, ...rest: unknown[]) => {
      if (path === file && failed < 2) {
        failed += 1;
        return Promise.reject(failure("EMFILE"));
      }
      return real(path, ...rest);
    };
    faults.fs.readFile = readFault;
    const { lock, withDeleteLock } = await startProcess();
    await withDeleteLock(() => lock.acquire("t"));
    expect(failed).toBeGreaterThanOrEqual(1);
    faults.fs.readFile = (real, path, ...rest) => real(path, ...rest);
    lock.release("t");
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
  });

  test("a release whose delete fails once still removes its own lock", async () => {
    const { lock } = await startProcess();
    await lock.acquire("t");
    let failed = false;
    faults.fs.rm = (real, path, ...rest) => {
      if (path === file && !failed) {
        failed = true;
        return Promise.reject(failure("EBUSY"));
      }
      return real(path, ...rest);
    };
    lock.release("t");
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
    expect(failed).toBe(true);
  });

  test("a lock written in place keeps its token when a read right after it fails", async () => {
    faults.fs.link = () => Promise.reject(failure("EPERM"));
    let acquiring = true;
    faults.fs.readFile = (real, path, ...rest) => {
      if (path === file && acquiring) return Promise.reject(failure("EMFILE"));
      return real(path, ...rest);
    };
    const { lock } = await startProcess();
    await lock.acquire("t");
    acquiring = false;
    expect(JSON.parse(readFileSync(file, "utf8")).pid).toBe(process.pid);
    lock.release("t");
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
  });

  test("a link that was made and still answers EEXIST is ours", async () => {
    faults.fs.link = async (real, ...paths) => {
      await real(...paths);
      throw failure("EEXIST");
    };
    const { lock } = await startProcess();
    const started = performance.now();
    await lock.acquire("t");
    expect(performance.now() - started).toBeLessThan(2000);
    lock.release("t");
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));
  });

  test("on a full disk only a delete takes the lock, without its owner", async () => {
    faults.fs.writeFile = () => Promise.reject(failure("ENOSPC"));
    faults.fs.open = async (real, path, ...rest) => {
      const handle = await real(path, ...rest);
      handle.writeFile = () => Promise.reject(failure("ENOSPC"));
      return handle;
    };
    const { lock, withDeleteLock } = await startProcess();
    expect((await refusal(lock.acquire("t"))).message).toContain("ENOSPC");
    expect(readdirSync(directory)).toEqual([]);

    await withDeleteLock(() => lock.acquire("t"));
    expect(readFileSync(file, "utf8")).toBe("");
    lock.release("t");
    await vi.waitFor(() => expect(existsSync(file)).toBe(false));

    // an empty lock that is not the one we took stays
    await withDeleteLock(() => lock.acquire("t"));
    rmSync(file);
    writeFileSync(join(directory, "keeps-the-inode"), "");
    writeFileSync(file, "");
    lock.release("t");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(existsSync(file)).toBe(true);
  });

  test("a process that answers EPERM exists", async () => {
    const { newLockOwner, ownerState } = await startProcess();
    const me = await newLockOwner();
    vi.spyOn(process, "kill").mockImplementation(() => {
      throw failure("EPERM");
    });
    expect(await ownerState(me)).toBe("alive");
  });

  test.runIf(PLATFORM === "linux")(
    "start times of a /proc that belongs to another pid namespace prove nothing",
    async () => {
      const { newLockOwner, ownerState } = await startProcess();
      const owner = { ...(await newLockOwner()), pid: live.pid!, startedAt: "1" };
      expect(await ownerState(owner)).toBe("dead");
      faults.fs.readlink = answer({ "/proc/self": "999999" });
      expect(await ownerState(owner)).toBe("unknown");
    }
  );

  test.runIf(PLATFORM === "linux").each([
    ["boot id", "bootId"],
    ["pid namespace", "pidNamespace"],
  ])("without a %s of its own a process judges nobody", async (_, field) => {
    faults.fs.readFile = answer(
      field === "bootId" ? { "/proc/sys/kernel/random/boot_id": undefined } : {}
    );
    faults.fs.readlink = answer(
      field === "pidNamespace" ? { "/proc/self/ns/pid": undefined } : {}
    );
    const { newLockOwner, ownerState } = await startProcess();
    const me = await newLockOwner();
    expect(me).toMatchObject({ [field]: "" });
    expect(await ownerState(me)).toBe("unknown");
    expect(await ownerState({ ...me, pid: 0x7ffffffe })).toBe("unknown");
  });

  describe("on macOS and Windows", () => {
    const answers: Record<string, (id: string) => string> = {
      darwin: (id) => `${id}\n`,
      win32: (id) =>
        `\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\r\n    MachineGuid    REG_SZ    ${id}\r\n\r\n`,
    };

    /** The state one system gives to a process id nobody uses here. */
    async function judge(platform: string, mine: string, theirs: string) {
      const asked = vi.fn();
      const identity = (id: string) => async (command: string) => {
        if (command === "ps") return "";
        asked();
        if (!id) throw failure("ENOENT");
        return answers[platform](id);
      };
      faults.execFile = identity(theirs);
      const other = await (await startProcess(platform)).newLockOwner();
      faults.execFile = identity(mine);
      const { newLockOwner, ownerState } = await startProcess(platform);
      await Promise.all([newLockOwner(), newLockOwner()]);
      expect(asked).toHaveBeenCalledTimes(2);
      return ownerState({ ...other, pid: 0x7ffffffe });
    }

    test.each(["darwin", "win32"])(
      "%s judges only the owners of the same system",
      async (platform) => {
        expect(await judge(platform, "AAAA-1", "AAAA-1")).toBe("dead");
        expect(await judge(platform, "AAAA-1", "BBBB-2")).toBe("unknown");
        expect(await judge(platform, "", "")).toBe("unknown");
      }
    );

    test("the Windows machine id is stored only as a hash", async () => {
      faults.execFile = async () => answers.win32("SECRET-GUID");
      const { newLockOwner } = await startProcess("win32");
      const { bootId } = await newLockOwner();
      expect(bootId).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  describe.runIf(PLATFORM === "linux")("after a reboot", () => {
    /** A process of this machine outside any container, on an ext4 disk. */
    async function rebooted(
      changes: { machine?: string; namespace?: string; type?: number; hereBootId?: string } = {}
    ) {
      faults.fs.readFile = answer({
        "/etc/machine-id":
          "machine" in changes ? changes.machine : `${MACHINE}\n`,
        ...("hereBootId" in changes
          ? { "/proc/sys/kernel/random/boot_id": changes.hereBootId }
          : {}),
      });
      faults.fs.readlink = answer({
        "/proc/self/ns/pid": changes.namespace ?? INITIAL,
      });
      faults.fs.statfs = () =>
        "type" in changes && changes.type === undefined
          ? Promise.reject(failure("EIO"))
          : Promise.resolve({ type: changes.type ?? 0xef53 });
      const loaded = await startProcess();
      const me = await loaded.newLockOwner();
      const before = {
        ...me,
        bootId: "the-boot-before",
        pidNamespace: INITIAL,
      };
      return { ...loaded, me, before };
    }

    test("the lock left before it is removed", async () => {
      const { lock, before } = await rebooted();
      // the same process id runs again, as another process
      writeFileSync(file, JSON.stringify({ ...before, pid: live.pid }));
      const started = performance.now();
      await lock.acquire("t");
      expect(performance.now() - started).toBeLessThan(2000);
      lock.release("t");
    });

    test("the machine id is stored only as a hash", async () => {
      const { me } = await rebooted();
      expect(me.machine).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(me)).not.toContain(MACHINE);
    });

    test("a machine without a boot id of its own accepts no earlier boot", async () => {
      const { endedBeforeReboot, before } = await rebooted({ hereBootId: "" });
      expect(before.bootId).not.toBe("");
      expect(await endedBeforeReboot(before, directory)).toBe(false);
    });

    test("any doubt about the owner keeps its lock", async () => {
      const { endedBeforeReboot, me, before } = await rebooted();
      expect(await endedBeforeReboot(before, directory)).toBe(true);
      for (const change of [
        { machine: "another" },
        { machine: undefined },
        { machine: "" },
        { host: "another" },
        { bootId: me.bootId },
        { bootId: "" },
        { pidNamespace: "pid:[4026532000]" },
        { pidNamespace: "" },
      ]) {
        expect(
          await endedBeforeReboot({ ...before, ...change }, directory),
          JSON.stringify(change)
        ).toBe(false);
      }
    });

    test.each([
      ["no machine id", { machine: undefined }],
      ["an empty machine id", { machine: "" }],
      ["a placeholder machine id", { machine: "uninitialized" }],
      ["a machine id of zeros", { machine: "0".repeat(32) }],
      ["a container", { namespace: "pid:[4026532000]" }],
      ["NFS", { type: 0x6969 }],
      ["overlayfs", { type: 0x794c7630 }],
      ["an unknown file system", { type: 1 }],
      ["a file system that does not answer", { type: undefined }],
    ])("%s here keeps the lock", async (_, changes) => {
      const { endedBeforeReboot, before } = await rebooted(changes);
      expect(await endedBeforeReboot(before, directory)).toBe(false);
    });
  });

  test("a writer behind busy servers that never leave a turn fails after a minute", async () => {
    // each server keeps the lock for one second of this clock
    let turn = 0;
    vi.spyOn(performance, "now").mockImplementation(() => turn * 1000);
    const { lock, newLockOwner } = await startProcess();
    const owner = await newLockOwner();
    const next = () => {
      const temp = join(directory, "next");
      writeFileSync(temp, JSON.stringify({ ...owner, token: `turn${turn++}` }));
      renameSync(temp, file);
    };
    next();
    const busy = setInterval(next, 10);
    try {
      const began = turn;
      const errors = await Promise.all([
        refusal(lock.acquire("t")),
        refusal(lock.acquire("t")),
      ]);
      const waited = turn - began;
      for (const error of errors) {
        expect(error.constructor.name).toBe("PersistenceLockTimeoutError");
        expect(error.message).toContain("busy");
        expect(error.message).toContain(file);
      }
      expect(waited).toBeGreaterThanOrEqual(60);
      expect(waited).toBeLessThan(90);
    } finally {
      clearInterval(busy);
    }
    rmSync(file);
    await lock.acquire("t");
    lock.release("t");
  });
});
