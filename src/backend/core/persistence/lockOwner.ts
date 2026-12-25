import { execFile } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { readFile, readlink, statfs } from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const LINUX = process.platform === "linux";

/** The pid namespace Linux creates at boot; its number is fixed in the kernel. */
const INITIAL_PID_NAMESPACE = "pid:[4026531836]";

/**
 * File systems of one machine at a time that keep their files over a reboot:
 * ext2/3/4, XFS, Btrfs, F2FS, ZFS, bcachefs and JFS, by their `statfs` type.
 */
const LOCAL_FILE_SYSTEMS = new Set([
  0xef53, 0x58465342, 0x9123683e, 0xf2f52010, 0x2fc12fc1, 0xca451a4e,
  0x3153464a,
]);

/**
 * @description Owner written in a persistence lock file
 * @summary A field is empty where the system does not tell it, and an empty
 * `bootId` or `pidNamespace` proves nothing. The process id alone never
 * identifies an owner.
 * @interface LockOwner
 * @category Persistence
 */
export interface LockOwner {
  /** Random id of this one acquisition; only its holder may release the lock. */
  token: string;
  pid: number;
  startedAt: string;
  host: string;
  /** Running system: the boot on Linux and macOS, the machine on Windows. */
  bootId: string;
  /** Linux pid namespace; `none` on macOS and Windows, which have none. */
  pidNamespace: string;
  /** Hash of the Linux machine id, which stays the same over a reboot. */
  machine?: string;
}

/**
 * @description What can be proven about the owner of a lock
 * @summary `unknown` is every doubt: another host, boot or pid namespace, or a
 * process whose start time cannot be read. Only `dead` allows a removal.
 * @typedef {string} OwnerState
 * @category Persistence
 */
export type OwnerState = "alive" | "dead" | "unknown";

/**
 * @description Read a process start time with `ps`, for systems without `/proc`
 * @summary The locale and the time zone are fixed, so two servers with other
 * settings read the same text for one process.
 * @param {number} pid - the process id.
 * @return {Promise<string>} the start time, or an empty text when it cannot be read.
 * @function psStartTime
 * @category Persistence
 */
export async function psStartTime(pid: number): Promise<string> {
  try {
    const { stdout } = await run("ps", ["-o", "lstart=", "-p", String(pid)], {
      env: { ...process.env, LC_ALL: "C", TZ: "UTC" },
    });
    return stdout.trim();
  } catch {
    return "";
  }
}

/** Start time of a process; `ended` when only its unreaped entry is left. */
async function processStart(
  pid: number
): Promise<{ startedAt: string; ended: boolean }> {
  if (!LINUX) return { startedAt: await psStartTime(pid), ended: false };
  try {
    // A /proc of another pid namespace numbers the processes differently.
    if ((await readlink("/proc/self")) !== String(process.pid)) {
      return { startedAt: "", ended: false };
    }
    const stat = await readFile(`/proc/${pid}/stat`, "utf8");
    // Fields from the third on: state is 3, num_threads 20, starttime 22.
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    return {
      startedAt: fields[19] ?? "",
      ended: fields[0] === "Z" && Number(fields[17]) <= 1,
    };
  } catch {
    return { startedAt: "", ended: false };
  }
}

const readText = (read: Promise<string>): Promise<string> =>
  read.then(
    (text) => text.trim(),
    () => ""
  );

/** A hash of a machine id that serves only for these records. */
const hashMachine = (id: string): string =>
  id && createHmac("sha256", id).update("harness persistence lock").digest("hex");

/** Output of a system program, or an empty text when it fails. */
const output = (file: string, args: string[]): Promise<string> =>
  readText(run(file, args, { timeout: 5_000 }).then(({ stdout }) => stdout));

/** Where this process runs, as far as this system tells it. */
async function currentSystem(): Promise<
  Pick<LockOwner, "bootId" | "pidNamespace" | "machine">
> {
  if (LINUX) {
    const id = await readText(readFile("/etc/machine-id", "utf8"));
    return {
      bootId: await readText(
        readFile("/proc/sys/kernel/random/boot_id", "utf8")
      ),
      pidNamespace: await readText(readlink("/proc/self/ns/pid")),
      // An image can carry a placeholder in place of an id.
      machine: hashMachine(/^(?!0+$)[0-9a-f]{32}$/.test(id) ? id : ""),
    };
  }
  if (process.platform === "darwin") {
    return {
      bootId: await output("/usr/sbin/sysctl", ["-n", "kern.bootsessionuuid"]),
      pidNamespace: "none",
    };
  }
  if (process.platform === "win32") {
    const found = await output(
      join(process.env.SystemRoot ?? "C:\\Windows", "System32", "reg.exe"),
      [
        "query",
        "HKLM\\SOFTWARE\\Microsoft\\Cryptography",
        "/v",
        "MachineGuid",
        "/reg:64",
      ]
    );
    const guid = /MachineGuid\s+REG_SZ\s+(\S+)/.exec(found)?.[1] ?? "";
    return { bootId: hashMachine(guid), pidNamespace: "none" };
  }
  return { bootId: "", pidNamespace: "" };
}

let self: Promise<Omit<LockOwner, "token">> | undefined;

/** Identity of this process; it never changes, so it is read once. */
function currentProcess(): Promise<Omit<LockOwner, "token">> {
  self ??= (async () => ({
    pid: process.pid,
    startedAt: (await processStart(process.pid)).startedAt,
    host: hostname(),
    ...(await currentSystem()),
  }))();
  return self;
}

/**
 * @description Owner record of this process for one acquisition
 * @return {Promise<LockOwner>} the record, with a new token.
 * @function newLockOwner
 * @category Persistence
 */
export async function newLockOwner(): Promise<LockOwner> {
  return { token: randomUUID(), ...(await currentProcess()) };
}

/**
 * @description Read the owner out of the content of a lock file
 * @param {string} text - the content of the file.
 * @return {LockOwner | undefined} the owner, or `undefined` when the content is
 * empty, cut short or not a complete record.
 * @function parseLockOwner
 * @category Persistence
 */
export function parseLockOwner(text: string): LockOwner | undefined {
  let value: Partial<LockOwner> | null;
  try {
    value = JSON.parse(text) as Partial<LockOwner> | null;
  } catch {
    return undefined;
  }
  const complete =
    !!value &&
    !!value.token &&
    !!value.host &&
    [
      value.token,
      value.startedAt,
      value.host,
      value.bootId,
      value.pidNamespace,
      value.machine ?? "",
    ].every((field) => typeof field === "string") &&
    Number.isInteger(value.pid) &&
    // 0 and negative numbers address process groups in a signal probe.
    (value.pid as number) > 0 &&
    (value.pid as number) <= 0x7fffffff;
  return complete ? (value as LockOwner) : undefined;
}

/**
 * @description Decide whether the owner of a lock is alive, dead or in doubt
 * @summary The process is looked up only when the record comes from this host,
 * running system and pid namespace, all of them known. It is dead when no such process exists, when it ended
 * and only waits to be reaped, or when the process with that id started at
 * another time.
 * @param {LockOwner} owner - the owner read from the lock.
 * @param {boolean} [seenAlive] - this same owner was already found alive; where
 * the start time costs a `ps` run, only its existence is checked again.
 * @return {Promise<OwnerState>} the proven state, `unknown` in any doubt.
 * @function ownerState
 * @category Persistence
 */
export async function ownerState(
  owner: LockOwner,
  seenAlive = false
): Promise<OwnerState> {
  const here = await currentProcess();
  if (
    !here.bootId ||
    !here.pidNamespace ||
    owner.host !== here.host ||
    owner.bootId !== here.bootId ||
    owner.pidNamespace !== here.pidNamespace
  ) {
    return "unknown";
  }
  try {
    process.kill(owner.pid, 0);
  } catch (error: unknown) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ESRCH") return "dead";
    // EPERM: the process exists under another user.
    if (code !== "EPERM") return "unknown";
  }
  if (seenAlive && !LINUX) return "alive";
  const { startedAt, ended } = await processStart(owner.pid);
  if (!startedAt || !owner.startedAt) return "unknown";
  if (startedAt !== owner.startedAt || ended) return "dead";
  return "alive";
}

/**
 * @description Whether the owner of a file ended with an earlier boot of this machine
 * @summary Linux only, and only when everything holds: same known machine id and
 * host, another known boot, both processes outside any container (initial pid
 * namespace), and a file on a local file system. A container can share all of its
 * names with one on another machine, so its records stay in doubt.
 * @param {LockOwner} owner - the owner read from the file.
 * @param {string} directory - the folder of that file.
 * @return {Promise<boolean>} `true` only when it is proven.
 * @function endedBeforeReboot
 * @category Persistence
 */
export async function endedBeforeReboot(
  owner: LockOwner,
  directory: string
): Promise<boolean> {
  const here = await currentProcess();
  if (
    !here.machine ||
    owner.machine !== here.machine ||
    owner.host !== here.host ||
    !here.bootId ||
    !owner.bootId ||
    owner.bootId === here.bootId ||
    here.pidNamespace !== INITIAL_PID_NAMESPACE ||
    owner.pidNamespace !== INITIAL_PID_NAMESPACE
  ) {
    return false;
  }
  return statfs(directory).then(
    ({ type }) => LOCAL_FILE_SYSTEMS.has(type >>> 0),
    () => false
  );
}
