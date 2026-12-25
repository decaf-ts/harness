import type {
  PtyBackend,
  PtyBackendSession,
  PtyBackendSpawnSpec,
  PtyReadRequest,
  PtyReadResult,
  PtyScreenSnapshot,
  PtySendRequest,
  PtySendResult,
  PtySessionStatus,
  PtySignal,
  PtySignalResult,
} from "@decaf-ts/integrations";
import type { IExitEvent, IPty } from "node-pty";
import { startTimeOf, endShellProcesses } from "./reap";
import { TERMINAL_LIVE_LIMITS } from "../../shared/live";
import {
  ShellNotFoundError,
  TerminalError,
  TerminalUnavailableError,
} from "../../shared/errors";
import { buildTerminalEnvironment } from "./environment";
import { resolveShellExecutable } from "./shell";

/** Version range of the optional native terminal module. */
export const NODE_PTY_RANGE = "^1.1.0";

/**
 * @description The command that repairs a failed load of the native module
 * @summary A missing package is installed; one that is there but does not load, built for another
 * Node.js version for example, is rebuilt.
 * @param {string} cause - first line of the load failure.
 * @returns {string} the command.
 * @function nodePtyRepairCommand
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function nodePtyRepairCommand(cause: string): string {
  return /Cannot find (module|package) 'node-pty'/.test(cause)
    ? "npm install node-pty@^1.1.0"
    : "npm rebuild node-pty";
}

/** Structural subset of the `node-pty` module the backend consumes. */
export interface NodePtyModule {
  spawn(
    file: string,
    args: string[],
    options: {
      name?: string;
      cols?: number;
      rows?: number;
      cwd?: string;
      env?: NodeJS.ProcessEnv;
    }
  ): IPty;
}

/** Outcome of loading the optional native module. */
export type NodePtyLoadResult =
  | { ok: true; module: NodePtyModule }
  | { ok: false; cause: string };

/** Loader seam used by tests to replace the dynamic import. */
export type NodePtyLoader = () => Promise<NodePtyLoadResult>;

let cachedLoad: Promise<NodePtyLoadResult> | undefined;

/**
 * @description Load the optional `node-pty` module once
 * @summary Uses a literal dynamic import so the plugin loader can resolve the
 * module from its cache snapshot. Never throws; a failure returns the first
 * line of the cause so the terminal degrades without taking the plugin down.
 * @returns {Promise<NodePtyLoadResult>} the cached load outcome.
 * @function loadNodePtyModule
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function loadNodePtyModule(): Promise<NodePtyLoadResult> {
  if (!cachedLoad) {
    cachedLoad = (async (): Promise<NodePtyLoadResult> => {
      try {
        const module = await import("node-pty");
        return { ok: true, module: module as unknown as NodePtyModule };
      } catch (error: unknown) {
        return {
          ok: false,
          // The first line says why; the require stack under it is server paths.
          cause: (error instanceof Error ? error.message : String(error)).split("\n")[0],
        };
      }
    })();
  }
  return cachedLoad;
}

/**
 * @description Forget the cached native module load
 * @summary Tests and reinstall retries use it to probe the module again.
 * @returns {void}
 * @function resetNodePtyLoad
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function resetNodePtyLoad(): void {
  cachedLoad = undefined;
}

/** Exit details delivered to the live terminal service. */
export interface NodePtyExitInfo {
  /** Process exit code. */
  exitCode: number | null;
  /** Signal name when the process was killed by a signal. */
  signal: string | null;
}

/** Live output and exit listeners bound to one spawned process. */
export interface NodePtySessionHandlers {
  /** Called for every raw output chunk. */
  onData?: (data: string) => void;
  /** Called once when the process ends. */
  onExit?: (info: NodePtyExitInfo) => void;
}

type PendingEvent =
  | { kind: "data"; data: string }
  | { kind: "exit"; info: NodePtyExitInfo };

const SIGNAL_NAMES: Record<number, string> = {
  1: "SIGHUP",
  2: "SIGINT",
  3: "SIGQUIT",
  4: "SIGILL",
  6: "SIGABRT",
  9: "SIGKILL",
  11: "SIGSEGV",
  13: "SIGPIPE",
  14: "SIGALRM",
  15: "SIGTERM",
  17: "SIGCHLD",
  18: "SIGCONT",
  19: "SIGSTOP",
  20: "SIGTSTP",
};

function signalNameOf(signal: number | null | undefined): string | null {
  if (signal === null || signal === undefined) return null;
  return SIGNAL_NAMES[signal] ?? `signal ${signal}`;
}

function clampDimension(
  value: number,
  bounds: { min: number; max: number; default: number }
): number {
  if (!Number.isFinite(value)) return bounds.default;
  return Math.min(bounds.max, Math.max(bounds.min, Math.floor(value)));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (typeof timer === "object" && "unref" in timer) timer.unref();
  });
}

class NodePtySession implements PtyBackendSession {
  /** Raw output accumulated since spawn, bounded by the transcript limit. */
  private transcript = "";
  /** Monotonic revision advanced by output and resize. */
  private sequence = 0;
  /** Whether the process ended. */
  private exited = false;
  /** Exit code once known. */
  private exitCode: number | null = null;
  /** Exit signal name once known. */
  private exitSignal: string | null = null;
  /** Whether close already ran. */
  private closed = false;
  /** Events produced before a listener was bound. */
  private readonly pending: PendingEvent[] = [];
  /** Currently bound live handlers, when any. */
  private handlers: NodePtySessionHandlers | undefined;
  /** Disposers of the native listeners. */
  private readonly dataDisposable: { dispose(): void };
  private readonly exitDisposable: { dispose(): void };
  /** Timestamp of the last output chunk. */
  private lastDataAt = Date.now();
  /** Kernel start time of the shell, so a reused pid is never taken for it. */
  private readonly startTime: string | undefined;

  constructor(
    private readonly pty: IPty,
    private readonly transcriptLimit: number,
    private readonly onClosed?: () => void
  ) {
    this.startTime = startTimeOf(pty.pid);
    this.dataDisposable = pty.onData((data) => this.receive(data));
    this.exitDisposable = pty.onExit((event) => this.finish(event));
  }

  /** Initial output already captured; the live service replays its own copy. */
  get motd(): string {
    return "";
  }

  /** Process id of the spawned terminal. */
  get pid(): number | undefined {
    return this.pty.pid;
  }

  /**
   * @description Attach live listeners, flushing events produced before binding
   * @param {NodePtySessionHandlers} handlers - output and exit callbacks.
   * @returns {function(): void} disposer that unbinds the listeners.
   */
  bind(handlers: NodePtySessionHandlers): () => void {
    this.handlers = handlers;
    const queued = this.pending.splice(0, this.pending.length);
    for (const event of queued) {
      if (event.kind === "data") handlers.onData?.(event.data);
      else handlers.onExit?.(event.info);
    }
    return () => {
      if (this.handlers === handlers) this.handlers = undefined;
    };
  }

  /**
   * @description Pause reading from the process for back-pressure
   */
  pause(): void {
    try {
      this.pty.pause();
    } catch {
      // The process may have ended; pausing is best effort.
    }
  }

  /**
   * @description Resume reading from the process after back-pressure clears
   */
  resume(): void {
    try {
      this.pty.resume();
    } catch {
      // The process may have ended; resuming is best effort.
    }
  }

  async write(text: string): Promise<void> {
    if (this.exited) {
      throw new TerminalError(
        "the terminal program has exited",
        "TerminalExitedError",
        409
      );
    }
    this.pty.write(text);
  }

  async send(request: PtySendRequest): Promise<PtySendResult> {
    const startLength = this.transcript.length;
    const startSequence = this.sequence;
    const timeoutMs = Math.max(
      1,
      Math.floor(request.timeoutMs ?? 30_000)
    );
    const idleMs = 250;
    const payload = `${request.text}${request.submit === false ? "" : "\r"}`;
    await this.write(payload);
    const deadline = Date.now() + timeoutMs;
    let waitReason: PtySendResult["waitReason"] = "inferred_idle";
    while (Date.now() < deadline) {
      if (request.signal?.aborted) {
        request.signal.throwIfAborted();
      }
      if (this.exited) {
        waitReason = "session_exit";
        break;
      }
      if (this.sequence > startSequence && Date.now() - this.lastDataAt >= idleMs) {
        waitReason = "inferred_idle";
        break;
      }
      if (Date.now() >= deadline) {
        waitReason = "timeout";
        break;
      }
      await delay(25);
    }
    const delta = this.transcript.slice(startLength);
    return {
      delta,
      viewport: this.screen().screen,
      waitReason,
      status: this.status(),
      truncated: false,
    };
  }

  read(request: PtyReadRequest = {}): PtyReadResult {
    const lines = this.transcript.split("\n");
    const totalLines = lines.length;
    const count = Math.max(1, Math.min(request.count ?? totalLines, totalLines));
    const newestOffset = Math.max(0, Math.floor(request.offset ?? 0));
    const end = Math.max(0, totalLines - newestOffset);
    const begin = Math.max(0, end - count);
    let text = lines.slice(begin, end).join("\n");
    let truncated = false;
    const maxBytes = request.maxBytes;
    if (typeof maxBytes === "number" && maxBytes > 0) {
      const buffer = Buffer.from(text, "utf8");
      if (buffer.byteLength > maxBytes) {
        text = buffer.subarray(buffer.byteLength - maxBytes).toString("utf8");
        truncated = true;
      }
    }
    return {
      text,
      totalLines,
      lineBegin: totalLines - end,
      lineEnd: totalLines - begin,
      truncated,
    };
  }

  screen(): PtyScreenSnapshot {
    const lines = this.transcript.split("\n");
    return {
      lines,
      screen: lines.join("\n"),
      totalLines: lines.length,
      sequence: this.sequence,
      status: this.status(),
    };
  }

  async signal(signal: PtySignal): Promise<PtySignalResult> {
    if (this.exited || this.closed) {
      return { delivered: true };
    }
    if (signal === "SIGINT" || signal === "SIGTSTP") {
      try {
        this.pty.write(signal === "SIGINT" ? "\x03" : "\x1a");
      } catch {
        // A terminal rejecting writes is already tearing down.
      }
      return { delivered: true, targetPgid: this.pty.pid };
    }
    try {
      this.pty.kill(signal);
    } catch {
      try {
        this.pty.kill();
      } catch {
        // Already exited or gone.
      }
    }
    return { delivered: true, targetPgid: this.pty.pid };
  }

  resize(cols: number, rows: number): void {
    if (this.exited || this.closed) return;
    const nextCols = clampDimension(cols, TERMINAL_LIVE_LIMITS.cols);
    const nextRows = clampDimension(rows, TERMINAL_LIVE_LIMITS.rows);
    try {
      this.pty.resize(nextCols, nextRows);
      this.sequence += 1;
    } catch {
      // A resize after exit or during teardown is ignored.
    }
  }

  status(): PtySessionStatus {
    if (!this.exited) return { kind: "running" };
    return {
      kind: "exited",
      exitCode: this.exitCode,
      signal: this.exitSignal as NodeJS.Signals | null,
    };
  }

  close(reason: string): Promise<void> {
    void reason;
    if (this.closed) return Promise.resolve();
    this.closed = true;
    const running = !this.exited;
    if (running) {
      try {
        this.pty.kill();
      } catch {
        // Already exited or gone.
      }
    }
    try {
      this.dataDisposable.dispose();
      this.exitDisposable.dispose();
    } catch {
      // Disposal is best effort.
    }
    this.onClosed?.();
    // What ignored the hangup is ended too.
    // Without a start time, a shell that ended earlier may have lost its pid to
    // another process group, so only one that was still running is followed.
    return running || this.startTime !== undefined
      ? endShellProcesses(this.pty.pid, this.startTime)
      : Promise.resolve();
  }

  private receive(data: string): void {
    this.transcript += data;
    if (this.transcript.length > this.transcriptLimit) {
      this.transcript = this.transcript.slice(
        this.transcript.length - this.transcriptLimit
      );
    }
    this.sequence += 1;
    this.lastDataAt = Date.now();
    if (this.handlers?.onData) this.handlers.onData(data);
    else this.pending.push({ kind: "data", data });
  }

  private finish(event: IExitEvent): void {
    if (this.exited) return;
    this.exited = true;
    this.exitCode = event.exitCode ?? null;
    this.exitSignal = signalNameOf(event.signal);
    this.sequence += 1;
    const info: NodePtyExitInfo = {
      exitCode: this.exitCode,
      signal: this.exitSignal,
    };
    if (this.handlers?.onExit) this.handlers.onExit(info);
    else this.pending.push({ kind: "exit", info });
  }
}

/** Options for {@link NodePtyBackend}. */
export interface NodePtyBackendOptions {
  /** Loader override used by tests; defaults to {@link loadNodePtyModule}. */
  loader?: NodePtyLoader;
  /** Maximum retained transcript bytes per session. */
  transcriptBytes?: number;
}

/**
 * @description Real-terminal backend over the optional `node-pty` module
 * @summary Implements the `@decaf-ts/integrations` `PtyBackend` seam so the
 * packaged session registry owns identity and cleanup while this backend owns
 * the real terminal, output events, resize reaching the process, `TERM` and the
 * login shell. The module is loaded by a literal dynamic import on first use;
 * when it is missing the backend reports the cause instead of failing the
 * plugin.
 * @class NodePtyBackend
 * @implements PtyBackend
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export class NodePtyBackend implements PtyBackend {
  /** Backend type registered with the session registry; the default type. */
  readonly type = "shell";

  private readonly loader: NodePtyLoader;
  private readonly transcriptBytes: number;
  private readonly sessions = new Map<string, NodePtySession>();
  private loadPromise: Promise<NodePtyLoadResult> | undefined;

  constructor(options: NodePtyBackendOptions = {}) {
    this.loader = options.loader ?? loadNodePtyModule;
    this.transcriptBytes =
      options.transcriptBytes ?? TERMINAL_LIVE_LIMITS.transcriptBytes;
  }

  /**
   * @description Probe the native module and report its load outcome
   * @returns {Promise<NodePtyLoadResult>} the cached load result.
   */
  probe(): Promise<NodePtyLoadResult> {
    if (!this.loadPromise) this.loadPromise = this.loader();
    return this.loadPromise;
  }

  /**
   * @description Start one real terminal process
   * @param {PtyBackendSpawnSpec} spec - registry-minted identity, argv, folder, environment and grid.
   * @returns {Promise<PtyBackendSession>} the unpublished session.
   * @throws {ShellNotFoundError} (422) when `argv[0]` cannot be found.
   * @throws {TerminalUnavailableError} (503) when `node-pty` cannot load.
   */
  async spawn(spec: PtyBackendSpawnSpec): Promise<PtyBackendSession> {
    const argv = spec.argv ?? [];
    if (argv.length === 0) {
      throw new ShellNotFoundError("a terminal requires a shell executable");
    }
    const env = spec.env ?? buildTerminalEnvironment(process.env, {}, "user");
    const executable = resolveShellExecutable(argv[0], { env });
    const loaded = await this.probe();
    if (!loaded.ok) {
      throw new TerminalUnavailableError(
        `terminal support is unavailable: ${loaded.cause}. Repair: ${nodePtyRepairCommand(loaded.cause)}`
      );
    }
    const cols = clampDimension(
      spec.cols ?? TERMINAL_LIVE_LIMITS.cols.default,
      TERMINAL_LIVE_LIMITS.cols
    );
    const rows = clampDimension(
      spec.rows ?? TERMINAL_LIVE_LIMITS.rows.default,
      TERMINAL_LIVE_LIMITS.rows
    );
    let pty: IPty;
    try {
      pty = loaded.module.spawn(executable, argv.slice(1), {
        name: "xterm-256color",
        cols,
        rows,
        cwd: spec.cwd,
        env,
      });
    } catch (error: unknown) {
      throw new TerminalError(
        `failed to start terminal: ${
          error instanceof Error ? error.message : String(error)
        }`,
        "TerminalSpawnError",
        500
      );
    }
    const session = new NodePtySession(pty, this.transcriptBytes, () =>
      this.sessions.delete(spec.sessionId)
    );
    this.sessions.set(spec.sessionId, session);
    return session;
  }

  /**
   * @description Bind live output and exit listeners to one session
   * @param {string} sessionId - registry-minted session id.
   * @param {NodePtySessionHandlers} handlers - output and exit callbacks.
   * @returns {function(): void} disposer that unbinds the listeners.
   */
  bind(sessionId: string, handlers: NodePtySessionHandlers): () => void {
    const session = this.sessions.get(sessionId);
    if (!session) return () => undefined;
    return session.bind(handlers);
  }

  /**
   * @description Pause output reading for one session
   * @param {string} sessionId - registry-minted session id.
   * @returns {void}
   */
  pause(sessionId: string): void {
    this.sessions.get(sessionId)?.pause();
  }

  /**
   * @description Resume output reading for one session
   * @param {string} sessionId - registry-minted session id.
   * @returns {void}
   */
  resume(sessionId: string): void {
    this.sessions.get(sessionId)?.resume();
  }
}
