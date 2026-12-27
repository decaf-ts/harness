/**
 * @module harness-remote/backend/ways/child
 * @description Runs a way's foreground child with a ready line, a time limit,
 * cancel, full end and a bounded, redacted output; also finds children a
 * killed server left behind.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import type { WayChild, WayExitInfo, WayNotStarted } from "./way.js";

/** Longest output kept for one child. */
export const CHILD_OUTPUT_MAX = 16_384;

/** Remove terminal escape sequences. */
export function stripAnsi(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "");
}

/** Replace control characters with a visible space. */
export function withoutControl(value: string, replacement: string): string {
  let out = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    out += code < 32 || code === 127 ? replacement : char;
  }
  return out;
}

/**
 * @description One line of a child's output fit to show
 * @summary Removes terminal escapes and control characters, hides the given
 * secrets and every long token-like run, collapses spaces and bounds the line.
 * @param {string} line - raw line.
 * @param {readonly string[]} [secrets] - exact values that must never appear.
 * @return {string} the safe line.
 * @function redactLine
 * @category Plugins
 */
export function redactLine(line: string, secrets: readonly string[] = []): string {
  let out = withoutControl(stripAnsi(line), " ");
  for (const secret of secrets) {
    if (typeof secret === "string" && secret.length > 0) {
      out = out.split(secret).join("[redacted]");
    }
  }
  return out
    .replace(/([A-Za-z0-9+/=_-]{32,})/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

/** The last useful line of a child's output. */
export function lastLineOf(output: string, secrets: readonly string[] = []): string {
  const lines = output
    .split(/\r?\n/)
    .map((line) => redactLine(line, secrets))
    .filter((line) => line.length > 0);
  return lines.at(-1) ?? "";
}

/** The last line that reads as an error, or the last useful line. */
export function lastErrorLineOf(output: string, secrets: readonly string[] = []): string {
  const lines = output
    .split(/\r?\n/)
    .map((line) => redactLine(line, secrets))
    .filter((line) => line.length > 0);
  return (
    [...lines]
      .reverse()
      .find((line) => /error|fail|invalid|denied|refused|cannot|unable|fatal|ERR\b/i.test(line)) ?? ""
  );
}

/** Helpers given to a caller that turns an ending into its own reason. */
export interface ChildOutputHelpers {
  lastLine(): string;
  lastErrorLine(): string;
  output(): string;
}

/** What the line handler asks the runner to do next. */
export type ChildLineDecision =
  | { readonly kind: "continue" }
  | { readonly kind: "ready" }
  | { readonly kind: "failed"; readonly result: WayNotStarted };

export interface ForegroundChildOptions {
  readonly binary: string;
  readonly args: readonly string[];
  /** Builder from `ctx.commandEnvironment`; the child environment comes only from it. */
  readonly childEnvironment: (overrides?: NodeJS.ProcessEnv) => NodeJS.ProcessEnv;
  /** Explicit entries or removals passed to the builder. */
  readonly env?: NodeJS.ProcessEnv;
  readonly startTimeoutMs: number;
  readonly timeoutReason: string | ((helpers: ChildOutputHelpers) => string);
  readonly signal?: AbortSignal;
  readonly secrets?: readonly string[];
  /** Called for every complete line; stateful checks live in the caller. */
  onLine(line: string, output: string): ChildLineDecision;
  /** Called when the child ends before it was ready. */
  onExit(info: WayExitInfo, helpers: ChildOutputHelpers): WayNotStarted;
  /** Called when the program could not be spawned. */
  onError(error: NodeJS.ErrnoException, helpers: ChildOutputHelpers): WayNotStarted;
  /** Runs after the child is gone when stop() is called (for example to undo a configuration). */
  onStop?(): Promise<void>;
}

export type ForegroundChildResult =
  | { readonly ok: true; readonly child: WayChild }
  | WayNotStarted;

/**
 * @description Spawn one foreground child until its ready line, timeout, end or cancel
 * @param {ForegroundChildOptions} options - how to start and judge the child.
 * @return {Promise<ForegroundChildResult>} the child, or why it did not start.
 * @function spawnForegroundChild
 * @category Plugins
 */
export function spawnForegroundChild(options: ForegroundChildOptions): Promise<ForegroundChildResult> {
  if (options.signal?.aborted) {
    return Promise.resolve({ ok: false, state: "failed", reason: "The start was cancelled" });
  }
  const secrets = options.secrets ?? [];
  return new Promise<ForegroundChildResult>((resolve) => {
    let settled = false;
    let terminating = false;
    let output = "";
    let pending = "";
    const exitListeners = new Set<(info: WayExitInfo) => void>();
    let exited = false;
    let exitInfo: WayExitInfo = { code: null, signal: null, output: "" };
    const env = options.childEnvironment(options.env);
    const child: ChildProcess = spawn(options.binary, [...options.args], {
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
      windowsHide: true,
      env,
    });

    const kill = (): void => {
      try {
        child.kill("SIGTERM");
      } catch {
        // already gone
      }
    };

    const onAbort = (): void => {
      if (settled || terminating) return;
      terminating = true;
      kill();
      void waitExit(child, 1_000).then(async (gone) => {
        if (!gone) {
          try {
            child.kill("SIGKILL");
          } catch {
            // already gone
          }
          await waitExit(child, 1_000);
        }
        settle({ ok: false, state: "failed", reason: "The start was cancelled" });
      });
    };
    const settle = (result: ForegroundChildResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };

    const fail = (result: WayNotStarted, killChild = true): void => {
      if (settled || terminating) return;
      if (!killChild) {
        settle(result);
        return;
      }
      terminating = true;
      kill();
      void waitExit(child, 1_000).then(async (gone) => {
        if (!gone) {
          try {
            child.kill("SIGKILL");
          } catch {
            // already gone
          }
          await waitExit(child, 1_000);
        }
        settle(result);
      });
    };

    const ready = (): void => {
      if (settled) return;
      const handle: WayChild = {
        pid: child.pid,
        stop: async (): Promise<void> => {
          if (!exited) {
            kill();
            const done = await waitExit(child, 5_000);
            if (!done) {
              try {
                child.kill("SIGKILL");
              } catch {
                // already gone
              }
              await waitExit(child, 1_000);
            }
          }
          await options.onStop?.().catch(() => undefined);
        },
        onExit: (listener) => {
          if (exited) {
            listener(exitInfo);
            return () => undefined;
          }
          exitListeners.add(listener);
          return () => void exitListeners.delete(listener);
        },
        lastOutputLine: () => lastLineOf(output, secrets),
        output: () => output,
      };
      settle({ ok: true, child: handle });
    };

    const helpers: ChildOutputHelpers = {
      lastLine: () => lastLineOf(output, secrets),
      lastErrorLine: () => lastErrorLineOf(output, secrets),
      output: () => output,
    };

    const handleLine = (raw: string): void => {
      const line = stripAnsi(raw).trim();
      if (!line) return;
      const decision = options.onLine(line, output);
      if (decision.kind === "ready") ready();
      else if (decision.kind === "failed") fail(decision.result);
    };

    const onChunk = (chunk: Buffer): void => {
      const text = chunk.toString("utf8");
      output = (output + text).slice(-CHILD_OUTPUT_MAX);
      pending += text;
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() ?? "";
      for (const line of lines) {
        handleLine(line);
        if (settled) return;
      }
    };
    child.stdout?.on("data", onChunk);
    child.stderr?.on("data", onChunk);

    const timer = setTimeout(() => {
      const reason =
        typeof options.timeoutReason === "function"
          ? options.timeoutReason(helpers)
          : options.timeoutReason;
      fail({
        ok: false,
        state: "failed",
        reason,
      });
    }, options.startTimeoutMs);
    timer.unref?.();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    if (options.signal?.aborted) onAbort();

    let exitHandled = false;
    const onExit = (code: number | null, signal: string | null): void => {
      if (exitHandled) return;
      exitHandled = true;
      if (pending.trim()) handleLine(pending);
      exited = true;
      exitInfo = { code, signal, output };
      for (const listener of [...exitListeners]) {
        try {
          listener(exitInfo);
        } catch {
          // listener failures do not affect the others
        }
      }
      if (settled || terminating) return;
      fail(options.onExit(exitInfo, helpers), false);
    };
    child.once("exit", onExit);
    child.once("error", (error: NodeJS.ErrnoException) => {
      fail(options.onError(error, helpers), false);
    });
  });
}

function waitExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      child.removeListener("exit", done);
      resolve(false);
    }, timeoutMs);
    timer.unref?.();
    const done = (): void => {
      clearTimeout(timer);
      resolve(true);
    };
    child.once("exit", done);
  });
}

/** What a leftover child has to look like to be ended by a new start. */
export interface LeftoverOptions {
  readonly platform: NodeJS.Platform;
  readonly procRoot?: string;
  readonly binary: string;
  /** Every one of these arguments must be present in the command line. */
  readonly includes: readonly string[];
  /** The program name check; arguments alone never decide for a public tunnel. */
  isProgram(argv: readonly string[], binary: string): boolean;
  /** When true, only a child that carries the owner variable is touched. */
  readonly requireOwnerMarker?: boolean;
  /** Owner of the way instance that scans; a child of this instance is not live. */
  readonly owner?: string;
}

function startTimeOf(procRoot: string, pid: number): string | undefined {
  try {
    const stat = readFileSync(join(procRoot, String(pid), "stat"), "utf8");
    const close = stat.lastIndexOf(")");
    if (close < 0) return undefined;
    const fields = stat.slice(close + 1).trim().split(/\s+/);
    return fields[19] || undefined;
  } catch {
    return undefined;
  }
}

function markerStartTime(): string {
  return startTimeOf("/proc", process.pid) ?? String(process.pid);
}

/**
 * @description The owner marker a way gives its child
 * @summary Holds this way's owner token, and the pid and start time of the server that owns the child,
 * so a child left behind after the server dies is recognised even when a session manager adopts it.
 * @param {string} owner - owner token of the way instance.
 * @return {string} the value of `HARNESS_REMOTE_CHILD_OWNER`.
 * @function childOwnerMarker
 * @category Plugins
 */
export function childOwnerMarker(owner: string): string {
  return `${owner}|${process.pid}|${markerStartTime()}`;
}

function ownerAlive(procRoot: string, markerPid: number | undefined, markerStart: string | undefined): boolean | undefined {
  if (markerPid === undefined || markerStart === undefined) return undefined;
  const start = startTimeOf(procRoot, markerPid);
  if (!start) return false;
  if (start !== markerStart) return false;
  try {
    const stat = readFileSync(join(procRoot, String(markerPid), "stat"), "utf8");
    const close = stat.lastIndexOf(")");
    const state = close >= 0 ? stat.slice(close + 1).trim().split(/\s+/)[0] : "";
    if (state === "Z" || state === "X") return false;
  } catch {
    return false;
  }
  return true;
}

function parseOwnerMarker(value: string): { owner: string; pid?: number; start?: string } {
  const parts = value.split("|");
  if (parts.length >= 3) {
    const pid = Number(parts[1]);
    return {
      owner: parts[0],
      ...(Number.isInteger(pid) && pid > 0 ? { pid } : {}),
      start: parts[2],
    };
  }
  return { owner: value };
}

function parentAlive(procRoot: string, entry: string, pid: number): boolean {
  let stat: string;
  try {
    stat = readFileSync(join(procRoot, entry, "stat"), "utf8");
  } catch {
    return false;
  }
  const close = stat.lastIndexOf(")");
  if (close < 0) return false;
  const fields = stat.slice(close + 1).trim().split(/\s+/);
  const parent = Number(fields[1]);
  if (!Number.isInteger(parent) || parent <= 1) return false;
  if (parent === pid) return false;
  const parentStart = startTimeOf(procRoot, parent);
  if (!parentStart) return false;
  try {
    const parentStat = readFileSync(join(procRoot, String(parent), "stat"), "utf8");
    const parentClose = parentStat.lastIndexOf(")");
    const parentState = parentClose >= 0 ? parentStat.slice(parentClose + 1).trim().split(/\s+/)[0] : "";
    if (parentState === "Z" || parentState === "X") return false;
  } catch {
    return false;
  }
  return true;
}

async function waitGone(procRoot: string, pid: number, timeoutMs: number): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (!existsSync(join(procRoot, String(pid)))) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // already gone
  }
}

/**
 * @description Ends children a killed server left behind
 * @summary A child of another live owner is left alone. When the caller
 * requires the owner marker, a process without it is never touched, whatever
 * its arguments say.
 * @param {LeftoverOptions} options - how to recognise the child.
 * @return {Promise<number>} how many children were ended.
 * @function endLeftoverChildren
 * @category Plugins
 */
export async function endLeftoverChildren(options: LeftoverOptions): Promise<number> {
  const procRoot =
    options.procRoot ?? (options.platform === "linux" ? "/proc" : undefined);
  if (!procRoot || !existsSync(procRoot)) return 0;
  let entries: string[];
  try {
    entries = readdirSync(procRoot);
  } catch {
    return 0;
  }
  let ended = 0;
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number(entry);
    if (pid === process.pid) continue;
    let cmdline: string;
    try {
      cmdline = readFileSync(join(procRoot, entry, "cmdline"), "utf8");
    } catch {
      continue;
    }
    const argv = cmdline.split("\u0000").filter((part) => part.length > 0);
    if (!argv.length) continue;
    if (!options.includes.every((part) => argv.includes(part))) continue;
    if (!options.isProgram(argv, options.binary)) continue;
    let marker: string | undefined;
    try {
      const env = readFileSync(join(procRoot, entry, "environ"), "utf8");
      marker = env
        .split("\u0000")
        .find((part) => part.startsWith("HARNESS_REMOTE_CHILD_OWNER="));
    } catch {
      marker = undefined;
    }
    if (options.requireOwnerMarker && !marker) continue;
    if (marker) {
      const parsed = parseOwnerMarker(marker.slice("HARNESS_REMOTE_CHILD_OWNER=".length));
      const alive = ownerAlive(procRoot, parsed.pid, parsed.start);
      if (alive === true) continue;
      if (alive === undefined) {
        if (parsed.owner !== options.owner && parentAlive(procRoot, entry, pid)) continue;
        if (options.requireOwnerMarker && parentAlive(procRoot, entry, pid)) continue;
      }
    }
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      continue;
    }
    ended += 1;
    await waitGone(procRoot, pid, 1_000);
  }
  return ended;
}

/** Default program check: the binary itself, its basename, or the program name. */
export function programNamed(program: RegExp) {
  return (argv: readonly string[], binary: string): boolean =>
    argv.some(
      (part) =>
        part === binary ||
        basename(part) === basename(binary) ||
        program.test(part)
    );
}
