import { readFileSync, readdirSync } from "node:fs";

/** How long a shell's processes get to leave after the hangup. */
const HANGUP_WAIT_MS = 300;

/** Fields of `/proc/<pid>/stat` after the command name, or nothing. */
function statOf(pid: number | string): string[] | undefined {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    return stat.slice(stat.lastIndexOf(")") + 2).split(" ");
  } catch {
    return undefined;
  }
}

/**
 * @description Kernel start time of a process
 * @param {number} pid - process id.
 * @returns {string | undefined} start time, or nothing where `/proc` is absent.
 * @function startTimeOf
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function startTimeOf(pid: number): string | undefined {
  return statOf(pid)?.[19];
}

/**
 * The running processes of the session the shell leads. A shell with job
 * control gives each job its own process group, so the group alone would miss
 * them.
 */
function sessionMembers(leader: number, startTime: string): number[] {
  // The pid now belongs to another process: nothing of the shell is left.
  const now = statOf(leader);
  if (now && now[19] !== startTime) return [];
  return readdirSync("/proc")
    .filter((name) => /^\d+$/.test(name))
    .filter((name) => {
      const fields = statOf(name);
      return fields?.[0] !== "Z" && Number(fields?.[3]) === leader;
    })
    .map(Number);
}

function kill(pid: number): void {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // Already gone.
  }
}

/**
 * @description End what is left of a closed shell
 * @summary Waits shortly for the hangup to work, then kills every process still
 * in the shell's session and never one outside it. A process that made its own
 * session (`setsid`, a daemon) is out of reach. Without `/proc` only the
 * shell's own process group is killed; Windows is not covered.
 * @param {number} leader - pid of the shell, which leads its session.
 * @param {string} [startTime] - its start time read at spawn.
 * @returns {Promise<void>} resolves once nothing reachable is left.
 * @function endShellProcesses
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export async function endShellProcesses(
  leader: number,
  startTime?: string
): Promise<void> {
  if (process.platform === "win32" || !(leader > 1)) return;
  const deadline = Date.now() + HANGUP_WAIT_MS;
  const left = () =>
    startTime === undefined ? [] : sessionMembers(leader, startTime);
  while (Date.now() < deadline) {
    if (startTime !== undefined && left().length === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  if (startTime === undefined) kill(-leader);
  else left().forEach(kill);
}
