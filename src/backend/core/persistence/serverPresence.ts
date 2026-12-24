import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";

const PRESENCE_PREFIX = "server-presence-";

/**
 * @description Record of one live harness server that uses a persistence data root
 * @summary Written beside the table locks so a later server can tell whether a
 * lock without an owner still belongs to a live process of the same data root.
 * The process id alone is never trusted: a record is live only when the process
 * exists and its start time still matches the recorded one.
 * @interface ServerPresence
 * @category Persistence
 */
export interface ServerPresence {
  pid: number;
  startedAt: string;
  host: string;
  token: string;
}

/**
 * @description Other server records found beside the table locks of one data root
 * @summary `live` are same-host servers proven alive; `foreign` are servers on
 * another host or records whose process cannot be verified, so a leftover lock
 * is never removed while one of them exists.
 * @interface ServerPeers
 * @category Persistence
 */
export interface ServerPeers {
  live: ServerPresence[];
  foreign: ServerPresence[];
}

const CURRENT_HOST = hostname();

/**
 * @description Read a process start time as a stable string
 * @summary Reads field 22 of `/proc/<pid>/stat` on Linux and falls back to
 * `ps -o lstart=` elsewhere. The prefix tells which source produced the value,
 * so two readers on one host compare like for like.
 * @param {number} pid - the process id to inspect.
 * @return {string | undefined} the start time, or `undefined` when it cannot be read.
 * @function readProcessStartTime
 * @category Persistence
 */
export function readProcessStartTime(pid: number): string | undefined {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const close = stat.lastIndexOf(")");
    if (close >= 0) {
      const fields = stat.slice(close + 2).trim().split(/\s+/);
      const start = fields[19];
      if (start) return `proc:${start}`;
    }
  } catch {
    // Not Linux or the process is gone; try the portable reader below.
  }
  try {
    const out = execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (out) return `ps:${out}`;
  } catch {
    // The process does not exist or `ps` is unavailable.
  }
  return undefined;
}

const SELF_START = readProcessStartTime(process.pid);

function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error: unknown) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function entryStatus(entry: ServerPresence): "live" | "dead" | "unknown" {
  if (entry.host !== CURRENT_HOST) return "unknown";
  if (!processExists(entry.pid)) return "dead";
  const start = readProcessStartTime(entry.pid);
  if (!start || !entry.startedAt) return "unknown";
  return start === entry.startedAt ? "live" : "dead";
}

function presencePath(directory: string, token: string): string {
  return join(directory, `${PRESENCE_PREFIX}${token}`);
}

/**
 * @description Record this process as a live server of one persistence data root
 * @summary The record is written to a temporary file and renamed into place so
 * another server never observes a half-written record.
 * @param {string} directory - the lock directory of the data root.
 * @param {string} token - the unique token of this server instance.
 * @return {Promise<void>} resolves once the record is visible.
 * @function registerServerPresence
 * @category Persistence
 */
export async function registerServerPresence(
  directory: string,
  token: string
): Promise<void> {
  await mkdir(directory, { recursive: true });
  const record: ServerPresence = {
    pid: process.pid,
    startedAt: SELF_START ?? "",
    host: CURRENT_HOST,
    token,
  };
  const temp = join(
    directory,
    `.${PRESENCE_PREFIX}${token}-${randomUUID()}`
  );
  await writeFile(temp, JSON.stringify(record), "utf8");
  await rename(temp, presencePath(directory, token));
}

/**
 * @description Remove this server's record from a persistence data root
 * @param {string} directory - the lock directory of the data root.
 * @param {string} token - the unique token of this server instance.
 * @return {Promise<void>} resolves once the record is gone.
 * @function unregisterServerPresence
 * @category Persistence
 */
export async function unregisterServerPresence(
  directory: string,
  token: string
): Promise<void> {
  await rm(presencePath(directory, token), { force: true });
}

/**
 * @description List the other server records registered for one data root
 * @summary Records of same-host processes whose process is gone or whose start
 * time changed are removed and ignored. Same-host records that cannot be
 * verified and records of another host are reported as `foreign`.
 * @param {string} directory - the lock directory of the data root.
 * @param {string} ownToken - this server's token, excluded from the result.
 * @return {Promise<ServerPeers>} live and foreign peers.
 * @function otherServerPeers
 * @category Persistence
 */
export async function otherServerPeers(
  directory: string,
  ownToken: string
): Promise<ServerPeers> {
  const names = await readdir(directory).catch(() => [] as string[]);
  const live: ServerPresence[] = [];
  const foreign: ServerPresence[] = [];
  for (const name of names) {
    if (!name.startsWith(PRESENCE_PREFIX)) continue;
    const token = name.slice(PRESENCE_PREFIX.length);
    if (token === ownToken) continue;
    const file = join(directory, name);
    let entry: ServerPresence;
    try {
      entry = JSON.parse(await readFile(file, "utf8")) as ServerPresence;
    } catch {
      continue;
    }
    if (
      !entry ||
      typeof entry.pid !== "number" ||
      typeof entry.token !== "string"
    ) {
      continue;
    }
    const status = entryStatus(entry);
    if (status === "live") live.push(entry);
    else if (status === "unknown") foreign.push(entry);
    else await rm(file, { force: true }).catch(() => undefined);
  }
  return { live, foreign };
}
