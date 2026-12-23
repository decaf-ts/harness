import { spawn, type ChildProcess } from "node:child_process";
import { ProviderConflictError, ProvidersError } from "../../shared/errors";
import { spawnCommand } from "./executable";

/** Time a process has to end by itself after it is asked to, before it is killed. */
const KILL_AFTER_MS = 2_000;
/** Longest output kept of one run. */
const MAX_OUTPUT_BYTES = 1024 * 1024;
/** Default time limit of one run. */
const RUN_TIMEOUT_MS = 15_000;

/** Where the life of a process is logged. */
export interface ProcessLog {
  info(message: string, meta?: object): void;
  warn(message: string, meta?: object): void;
}

/** One process to start. */
export interface CliProcessRequest {
  /** Id of the CLI. */
  cli: string;
  /** Path of the program. */
  command: string;
  args: readonly string[];
  /** The whole environment of the process. */
  env: Record<string, string | undefined>;
  cwd: string;
  /** Why it starts, for the log: words of the harness, never what the user wrote. */
  reason: string;
  /** Conversation it answers. */
  conversation?: string;
}

/** What a process that ended by itself left. */
export interface CliRunResult {
  /** Exit code; `null` when a signal ended it. */
  code: number | null;
  stdout: string;
}

interface Tracked {
  child: ChildProcess;
  request: CliProcessRequest;
  /** Settles when the process is gone, with everything it started. */
  ended: Promise<void>;
  /** Why it is being ended, once somebody asked. */
  ending?: string;
}

/**
 * @description Every process of the CLIs
 * @summary The only place that starts one, so that turning a CLI off, archiving a conversation or
 * stopping the server ends them all. Each process leads a group of its own: what it started ends
 * with it, however it ended. The log has the CLI, the conversation and the reason, and never an
 * argument, a variable or a line of output.
 * @class CliProcesses
 * @category Providers
 * @example
 * const { stdout } = await processes.run({ cli, command, args: ["--version"], env, cwd, reason: "version" });
 */
export class CliProcesses {
  private readonly live = new Set<Tracked>();
  private closed = false;

  constructor(private readonly log: ProcessLog) {}

  /** Number of processes that are running. */
  get size(): number {
    return this.live.size;
  }

  /**
   * @description Start a process and keep it until it ends
   * @param {CliProcessRequest} request - what to start.
   * @return {ChildProcess} the process, with its three streams open.
   * @throws {ProviderConflictError} (409) after {@link CliProcesses.close}.
   */
  start(request: CliProcessRequest): ChildProcess {
    if (this.closed) throw new ProviderConflictError("The CLIs are turned off");
    const { command, args, shell } = spawnCommand(request.command, request.args);
    const child = spawn(command, args, {
      cwd: request.cwd,
      env: request.env as NodeJS.ProcessEnv,
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      ...(shell ? { shell } : {}),
    });
    // A program that leaves before it reads its input breaks the pipe; its end says the rest.
    child.stdin.on("error", () => undefined);
    const tracked: Tracked = {
      child,
      request,
      ended: new Promise((resolve) => {
        const finish = (how: string) => {
          if (!this.live.delete(tracked)) return;
          this.signal(child, "SIGKILL");
          this.log.info("CLI process ended", {
            ...this.named(request),
            reason: tracked.ending ?? how,
          });
          resolve();
        };
        child.once("exit", (code, signal) => finish(signal ?? `exit code ${code}`));
        child.once("error", (error: NodeJS.ErrnoException) => {
          if (child.pid === undefined) finish(`could not start: ${error.code ?? "unknown"}`);
        });
      }),
    };
    this.live.add(tracked);
    this.log.info("CLI process started", { ...this.named(request), reason: request.reason });
    return child;
  }

  /**
   * @description Run a program to its end and read what it printed
   * @param {CliProcessRequest} request - what to run.
   * @param {number} [timeoutMs] - time limit; past it the process is ended.
   * @return {Promise<CliRunResult>} the exit code and the output, also of a program that failed.
   * @throws {ProvidersError} (503) when it does not start, does not end in time or prints too much.
   */
  async run(request: CliProcessRequest, timeoutMs = RUN_TIMEOUT_MS): Promise<CliRunResult> {
    const child = this.start(request);
    child.stdin?.end();
    child.stderr?.resume();
    const chunks: Buffer[] = [];
    let size = 0;
    return new Promise((resolve, reject) => {
      let failed = false;
      const fail = (why: string) => {
        if (failed) return;
        failed = true;
        clearTimeout(timer);
        this.log.warn("CLI process failed", { ...this.named(request), reason: why });
        void this.end(child, why).then(() =>
          reject(new ProvidersError(`The CLI "${request.cli}" ${why}`, "CliProcessError", 503))
        );
      };
      const timer = setTimeout(() => fail("did not answer in time"), timeoutMs);
      child.stdout?.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size <= MAX_OUTPUT_BYTES) chunks.push(chunk);
        else fail("answered too much");
      });
      child.once("error", () => fail("could not be started"));
      child.once("close", (code) => {
        clearTimeout(timer);
        if (!failed) resolve({ code, stdout: Buffer.concat(chunks).toString("utf8") });
      });
    });
  }

  /**
   * @description End one process and everything it started
   * @param {ChildProcess} child - a process of {@link CliProcesses.start}.
   * @param {string} reason - why, for the log.
   * @return {Promise<void>} resolves when it is gone; at once for one that already ended.
   */
  async end(child: ChildProcess, reason: string): Promise<void> {
    const tracked = [...this.live].find((entry) => entry.child === child);
    if (tracked) await this.stop(tracked, reason);
  }

  /**
   * @description End every process of a CLI, or of one conversation
   * @param {Object} which - the CLI, the conversation, or neither for all of them.
   * @param {string} reason - why, for the log.
   * @return {Promise<void>} resolves when they are gone.
   */
  async endAll(which: { cli?: string; conversation?: string }, reason: string): Promise<void> {
    await Promise.all(
      [...this.live]
        .filter(
          ({ request }) =>
            (which.cli === undefined || request.cli === which.cli) &&
            (which.conversation === undefined || request.conversation === which.conversation)
        )
        .map((tracked) => this.stop(tracked, reason))
    );
  }

  /**
   * @description End every process and start no other
   * @param {string} reason - why, for the log.
   * @return {Promise<void>} resolves when they are gone.
   */
  async close(reason: string): Promise<void> {
    this.closed = true;
    await this.endAll({}, reason);
  }

  private async stop(tracked: Tracked, reason: string): Promise<void> {
    if (!tracked.ending) {
      tracked.ending = reason;
      this.signal(tracked.child, "SIGTERM");
    }
    const timer = setTimeout(() => this.signal(tracked.child, "SIGKILL"), KILL_AFTER_MS);
    await tracked.ended;
    clearTimeout(timer);
  }

  /** Signals the whole group; one that is already gone is not an error. */
  private signal(child: ChildProcess, signal: NodeJS.Signals): void {
    if (child.pid === undefined) return;
    try {
      if (process.platform !== "win32") process.kill(-child.pid, signal);
      else {
        spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }).on(
          "error",
          () => child.kill()
        );
      }
    } catch {
      // the group already ended
    }
  }

  private named({ cli, conversation }: CliProcessRequest): object {
    return { cli, ...(conversation ? { conversation } : {}) };
  }
}
