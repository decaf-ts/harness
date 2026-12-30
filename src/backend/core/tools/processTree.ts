import { spawnSync, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { childEnvironment } from "./childEnvironment";

/**
 * @description Environment variable that names the command a process belongs to
 * @summary Children inherit it, so a process that left the group of its command, or lost its
 * parent, is still found. Its value is the id of this server and the id of the command.
 * @const COMMAND_MARK
 * @category Tools
 */
export const COMMAND_MARK = "DECAF_HARNESS_COMMAND";

/** This copy of the server: the commands of another one on the same computer are not ours. */
const HOST_ID = `${process.pid}-${randomUUID()}`;
const POLL_MS = 25;
/** Rounds of SIGKILL: a process may start another one while the list is read. */
const KILL_ROUNDS = 20;

interface ProcessRow {
  pid: number;
  ppid: number;
  pgid: number;
  /** Start time: with the pid it names one process, also after the number is used again. */
  start: string;
  /** Whether the process carries the text in its environment. */
  carries(text: string): boolean;
}

/** One process of Linux, or `undefined` when it is gone or only waits to be collected. */
function linuxProcess(pid: number): ProcessRow | undefined {
  let stat: string;
  try {
    stat = readFileSync(`/proc/${pid}/stat`, "utf8");
  } catch {
    return undefined;
  }
  // The name of the program may have spaces and parentheses; the fields start after the last one.
  const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
  if (fields[0] === "Z" || fields[0] === "X") return undefined;
  return {
    pid,
    ppid: Number(fields[1]),
    pgid: Number(fields[2]),
    start: fields[19],
    carries(text) {
      try {
        return readFileSync(`/proc/${pid}/environ`, "latin1").includes(text);
      } catch {
        return false;
      }
    },
  };
}

/** The processes of the computer; empty when they cannot be read. */
function processes(): ProcessRow[] {
  if (process.platform === "linux") {
    let names: string[];
    try {
      names = readdirSync("/proc");
    } catch {
      return [];
    }
    return names
      .filter((name) => /^\d+$/.test(name))
      .map((name) => linuxProcess(Number(name)))
      .filter((row): row is ProcessRow => row !== undefined);
  }
  if (process.platform === "win32") return [];
  // `-E` adds the environment to the command on macOS.
  const flags = process.platform === "darwin" ? ["-A", "-E", "-ww"] : ["-A"];
  const listed = spawnSync(
    "ps",
    [...flags, "-o", "pid=,ppid=,pgid=,stat=,lstart=,command="],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: childEnvironment({ LC_ALL: "C" }) }
  );
  const rows: ProcessRow[] = [];
  for (const line of (listed.stdout ?? "").split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+((?:\S+\s+){4}\S+)\s?(.*)$/.exec(line);
    if (!match || match[4].startsWith("Z")) continue;
    rows.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      pgid: Number(match[3]),
      start: match[5],
      carries: (text) => match[6].includes(text),
    });
  }
  return rows;
}

/** The rows that `owns` accepts and everything they started; never this process. */
function family(rows: ProcessRow[], owns: (row: ProcessRow) => boolean): ProcessRow[] {
  const children = new Map<number, ProcessRow[]>();
  for (const row of rows) {
    const siblings = children.get(row.ppid);
    if (siblings) siblings.push(row);
    else children.set(row.ppid, [row]);
  }
  const found = new Set(rows.filter((row) => row.pid !== process.pid && owns(row)));
  // A set also visits what is added while it is read.
  for (const row of found) for (const child of children.get(row.pid) ?? []) found.add(child);
  return [...found];
}

/**
 * Signals the groups of processes that were just read. A process leaves its group only inside its
 * own session, and each command starts one, so the whole group belongs to the command.
 */
function signalRows(rows: ProcessRow[], all: ProcessRow[], signal: NodeJS.Signals): void {
  const own = all.find((row) => row.pid === process.pid)?.pgid;
  const targets = new Set(
    rows.map((row) => (row.pgid > 1 && row.pgid !== own ? -row.pgid : row.pid))
  );
  for (const target of targets) {
    try {
      process.kill(target, signal);
    } catch {
      // It ended after the list was read.
    }
  }
}

function endWindowsTree(pid: number): void {
  spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
    stdio: "ignore",
    windowsHide: true,
  });
}

const live = new Set<ProcessTree>();

/**
 * @description One command that runs, with everything it started
 * @summary Finds the processes of a command by its group, by their parents and by
 * {@link COMMAND_MARK}, so a child that detached itself is found too. A number is signalled only
 * while it is known to be of this command: the group number of the first process counts until that
 * process is collected, and after that only processes that were seen before, carry the mark or
 * descend from one that does.
 * @class ProcessTree
 * @category Tools
 */
export class ProcessTree {
  private readonly mark: string | undefined;
  private known = new Map<number, string>();

  /**
   * @param {ChildProcess} child - the first process, started in its own group.
   * @param {NodeJS.ProcessEnv} [environment] - the environment it was started with, see {@link commandMark}.
   */
  constructor(
    private readonly child: Pick<ChildProcess, "pid" | "exitCode" | "signalCode">,
    environment: NodeJS.ProcessEnv = {}
  ) {
    this.mark = environment[COMMAND_MARK];
    live.add(this);
  }

  /** Whether the number of the first process, and of its group, is still ours. */
  private get held(): boolean {
    return (
      this.child.pid !== undefined &&
      this.child.exitCode === null &&
      this.child.signalCode === null
    );
  }

  /**
   * @description Read which processes of the command live now
   * @return {number} how many there are.
   * @method
   * @memberOf ProcessTree
   */
  look(): number {
    return this.collect(processes()).length;
  }

  /**
   * @description Stop watching a command that ended by itself
   * @summary What it left in the background goes on until the server ends.
   * @return {void}
   * @method
   * @memberOf ProcessTree
   */
  release(): void {
    live.delete(this);
  }

  /**
   * @description Signal every process of the command, at once
   * @param {NodeJS.Signals} signal - the signal; Windows ends the tree whatever it is.
   * @return {number} how many processes were there.
   * @method
   * @memberOf ProcessTree
   */
  signal(signal: NodeJS.Signals): number {
    if (process.platform === "win32") {
      if (!this.held) return 0;
      endWindowsTree(this.child.pid as number);
      return 1;
    }
    const all = processes();
    const rows = this.collect(all);
    signalRows(rows, all, signal);
    // The list could not be read: the group is still ours while its first process is.
    if (all.length === 0 && this.held) {
      try {
        process.kill(-(this.child.pid as number), signal);
        return 1;
      } catch {
        return 0;
      }
    }
    return rows.length;
  }

  /**
   * @description End the command: SIGTERM, and SIGKILL for what is left after the grace
   * @param {number} graceMs - time a process has to end by itself, in milliseconds.
   * @return {Promise<void>} resolves when nothing is left, or shortly after SIGKILL.
   * @method
   * @memberOf ProcessTree
   */
  async end(graceMs: number): Promise<void> {
    try {
      const until = Date.now() + graceMs;
      this.signal("SIGTERM");
      while (Date.now() < until) {
        await sleep(Math.min(POLL_MS, Math.max(1, until - Date.now())));
        if (!this.anyKnown() && !this.held && this.look() === 0) return;
      }
      for (let round = 0; round < KILL_ROUNDS; round += 1) {
        if (this.signal("SIGKILL") === 0 && !this.held) return;
        await sleep(POLL_MS);
      }
    } finally {
      this.release();
    }
  }

  private collect(rows: ProcessRow[]): ProcessRow[] {
    const { pid } = this.child;
    const { held, known, mark } = this;
    const found = family(
      rows,
      (row) =>
        known.get(row.pid) === row.start ||
        (held && (row.pid === pid || row.pgid === pid)) ||
        (mark !== undefined && row.carries(mark))
    );
    this.known = new Map(found.map((row) => [row.pid, row.start]));
    return found;
  }

  /** The cheap question between two readings of the whole list. */
  private anyKnown(): boolean {
    if (process.platform !== "linux") return false;
    return [...this.known].some(([pid, start]) => linuxProcess(pid)?.start === start);
  }
}

/** Signals every process that the commands of this server left, also in the background. */
function signalCommands(signal: NodeJS.Signals): number {
  let count = 0;
  for (const tree of live) count += tree.signal(signal);
  if (process.platform === "win32") return count;
  const all = processes();
  const rows = family(all, (row) => row.carries(`${COMMAND_MARK}=${HOST_ID}`));
  signalRows(rows, all, signal);
  return count + rows.length;
}

/**
 * @description End every command this server started, also what they left in the background
 * @summary `closeOnSignal` calls it while the server closes.
 * @param {number} [graceMs] - time between SIGTERM and SIGKILL, in milliseconds.
 * @return {Promise<void>} resolves when nothing is left, or after SIGKILL.
 * @function endCommands
 * @category Tools
 */
export async function endCommands(graceMs = 1_000): Promise<void> {
  if (!watching) return;
  const until = Date.now() + graceMs;
  let left = signalCommands("SIGTERM");
  while (left > 0 && Date.now() < until) {
    await sleep(POLL_MS);
    const marked = processes();
    left = family(marked, (row) => row.carries(`${COMMAND_MARK}=${HOST_ID}`)).length;
  }
  killCommands();
}

/** Synchronous, for a process that is ending: nothing after it can wait. */
function killCommands(): void {
  for (let round = 0; round < 3; round += 1) if (signalCommands("SIGKILL") === 0) return;
}

let watching = false;

/**
 * Ends the commands with this process when it exits, synchronously. An embedding host keeps its own
 * signal handling: a program that owns its process installs {@link endCommandsOnSignal}.
 */
function watchHostExit(): void {
  if (watching) return;
  watching = true;
  process.prependListener("exit", killCommands);
}

/**
 * @description End the commands and die of the signal, as a program that owns its process does
 * @summary For a program this repository starts (`harness run`, the SDK and ACP stdio servers). The
 * first SIGINT, SIGTERM or SIGHUP ends every command, then re-sends the signal so the process dies
 * of it with the same exit status. A later signal ends the process at once. An embedding host keeps
 * its own handlers and does not call this; its `exit` handler ends the commands when it exits.
 * @return {function(): void} removes the signal handlers, for a clean shutdown that does not die of a signal.
 * @function endCommandsOnSignal
 * @category Tools
 */
export function endCommandsOnSignal(): () => void {
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  const listeners = new Map<NodeJS.Signals, () => void>();
  const remove = (): void => {
    for (const [signal, listener] of listeners) process.off(signal, listener);
    listeners.clear();
  };
  for (const signal of signals) {
    const listener = (): void => {
      remove();
      void endCommands().finally(() => process.kill(process.pid, signal));
    };
    listeners.set(signal, listener);
    process.on(signal, listener);
  }
  return remove;
}

/**
 * @description The mark of one new command, to add to its environment
 * @summary From the first call on, the end of this process ends the marked commands. Do not mark a
 * program that has to outlive the server, such as an editor opened for the user.
 * @return {Record<string, string>} {@link COMMAND_MARK} with a value of its own.
 * @function commandMark
 * @category Tools
 */
export function commandMark(): Record<string, string> {
  watchHostExit();
  return { [COMMAND_MARK]: `${HOST_ID}:${randomUUID()}` };
}
