import "reflect-metadata";
import { resolve } from "node:path";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { PtySessionService } from "@decaf-ts/integrations";
import { TerminalEnvironment } from "../config";
import type {
  TerminalEnvironmentBuilder,
  TerminalSessionSecrets,
  TerminalWholeEnvironmentBuilder,
} from "../../shared/contracts";
import { TERMINAL_LIVE_LIMITS, isBottomTerminal } from "../../shared/live";
import type {
  TerminalAttachRequest,
  TerminalInfo,
  TerminalKind,
  TerminalPinScope,
  TerminalResizeResult,
  TerminalSettingsData,
  TerminalSkipWaitResult,
  TerminalState,
  TerminalStatus,
  TerminalStreamEvent,
  TerminalTranscript,
  TerminalWatchRequest,
  TerminalWaiting,
} from "../../shared/live";
import {
  ShellNotFoundError,
  TerminalError,
  TerminalExitedError,
  TerminalLimitError,
  TerminalNotFoundError,
  TerminalUnavailableError,
  asTerminalError,
} from "../../shared/errors";
import {
  nodePtyRepairCommand,
  NodePtyBackend,
} from "../pty/NodePtyBackend";
import {
  buildTerminalEnvironment,
  terminalEnvironmentOverrides,
} from "../pty/environment";
import { trimTranscript } from "../pty/transcript";
import {
  defaultShell,
  resolveShellExecutable,
  shellDisplayName,
  shellSpawnArgs,
  splitShellArgs,
  unquotePath,
} from "../pty/shell";

/** Response surface the SSE writer needs. */
export interface TerminalSseResponse {
  writeHead(status: number, headers: Record<string, string>): unknown;
  getHeader?(name: string): unknown;
  flushHeaders?(): void;
  write(chunk: string): boolean;
  end(): unknown;
  on(event: "close" | "drain", listener: () => void): unknown;
  destroy?(): unknown;
  /** Node's socket timeout: it starts again while queued bytes are still leaving. */
  setTimeout?(ms: number, listener?: () => void): unknown;
  off?(event: "close" | "drain", listener: () => void): unknown;
  removeListener?(event: "close" | "drain", listener: () => void): unknown;
  readonly writableEnded?: boolean;
  readonly destroyed?: boolean;
}

/** Sink the live service writes stream events into. */
export interface TerminalStreamSink {
  /** Sends one event; `false` when the client should drain first. */
  send(event: TerminalStreamEvent): boolean;
  /** Calls the listener once the client caught up; returns its disposer. */
  onDrain(listener: () => void): () => void;
  /** Calls the listener when the stream ends. */
  onClose(listener: () => void): void;
  /**
   * Calls the listener when the page itself is gone. A sink without it is the connection of its
   * page, so the end of the stream says both.
   */
  onPageGone?(listener: () => void): void;
  /** Ends the stream. */
  end?(): void;
  /** Cuts the stream of a reader that would never take what was written. */
  destroy?(): void;
  /** Calls the listener once nothing leaves for `ms`; returns its disposer. */
  watchStall?(ms: number, listener: () => void): () => void;
}

/**
 * @description Server-sent events writer for one terminal stream
 * @summary Writes the SSE headers once, names each event after its `type`
 * field, sends a keep-alive comment every 15 s and exposes the response's
 * drain and close signals so the live service can pause slow readers.
 * @class TerminalSseWriter
 * @implements TerminalStreamSink
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export class TerminalSseWriter implements TerminalStreamSink {
  private readonly ping: ReturnType<typeof setInterval>;
  private ended = false;

  constructor(private readonly response: TerminalSseResponse) {
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    response.flushHeaders?.();
    this.ping = setInterval(() => this.write(": ping\n\n"), 15_000);
    if (typeof this.ping === "object" && "unref" in this.ping) {
      this.ping.unref();
    }
    response.on("close", () => clearInterval(this.ping));
  }

  send(event: TerminalStreamEvent): boolean {
    return this.write(
      `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
    );
  }

  onClose(listener: () => void): void {
    this.response.on("close", listener);
  }

  onDrain(listener: () => void): () => void {
    this.response.on("drain", listener);
    return () => {
      if (typeof this.response.off === "function") {
        this.response.off("drain", listener);
      } else if (typeof this.response.removeListener === "function") {
        this.response.removeListener("drain", listener);
      }
    };
  }

  end(): void {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.ping);
    if (!this.response.writableEnded) this.response.end();
  }

  watchStall(ms: number, listener: () => void): () => void {
    if (!this.response.setTimeout) {
      const timer = setTimeout(listener, ms);
      if (typeof timer === "object" && "unref" in timer) timer.unref();
      return () => clearTimeout(timer);
    }
    this.response.setTimeout(ms, listener);
    return () => {
      this.response.off?.("timeout" as "close", listener);
      this.response.setTimeout!(0);
    };
  }

  destroy(): void {
    if (!this.response.destroy) return this.end();
    this.ended = true;
    clearInterval(this.ping);
    this.response.destroy();
  }

  private write(chunk: string): boolean {
    if (
      this.ended ||
      this.response.writableEnded ||
      this.response.destroyed
    ) {
      return false;
    }
    return this.response.write(chunk);
  }
}

/** One active agent wait record. */
export interface TerminalWaitRecord {
  /** Pattern being awaited. */
  needle: string;
  /** Epoch milliseconds when the wait started. */
  since: number;
  /** Whether the user skipped the wait. */
  skipped: boolean;
}

/** Outcome of a terminal wait. */
export type TerminalWaitResult =
  | {
      kind: "found";
      needle: string;
      line: number;
      column: number;
      match: string;
      elapsedMs: number;
    }
  | { kind: "timeout"; needle: string; timeoutMs: number; totalLines: number }
  | {
      kind: "exited";
      needle: string;
      exitCode: number | null;
      signal: string | null;
    }
  | { kind: "skipped"; needle: string };

interface SpawnSpec {
  id: string;
  kind: TerminalKind;
  title: string;
  command: string;
  sessionId: string | null;
  workspaceId: string | null;
  root: string;
  cols: number;
  rows: number;
  pinned: TerminalPinScope | null;
  createdAt: number;
}

/** One start that is under way, registered in the same step as the call. */
interface PendingStart {
  readonly id: string;
  readonly kind: TerminalKind;
  sessionId: string | null;
  /** Session key while this start holds a place under the limit. */
  place: string | null;
  /** Set by a close, an archive, the agent switch or the plugin stop. */
  cancelled: boolean;
  /** Settles when the start is over. */
  done: Promise<unknown>;
}

interface ClientConnection {
  readonly clientId: string;
  readonly sink: TerminalStreamSink;
  watched: { workspaceId?: string; sessionId?: string };
  blocked: boolean;
  pending: TerminalStreamEvent[];
  closed: boolean;
  /** Terminals this page parked, so a later stream loss handles the draft rule. */
  parked: Set<string>;
  disposeDrain?: () => void;
  /** Output queued in `pending`. */
  waiting: number;
  /** Stops the watch on a page that is behind. */
  unwatchStall?: () => void;
}

interface LiveTerminalRecord {
  id: string;
  kind: TerminalKind;
  title: string;
  command: string;
  shell: string;
  shellName: string;
  state: TerminalState;
  exitCode: number | null;
  signal: string | null;
  pid?: number;
  cols: number;
  rows: number;
  workspaceId: string | null;
  sessionId: string | null;
  workspaceRoot: string;
  owner: string;
  ptyId: string;
  transcript: string;
  clients: Set<string>;
  graceTimer?: ReturnType<typeof setTimeout>;
  waits: TerminalWaitRecord[];
  pinned: TerminalPinScope | null;
  createdAt: number;
  paused: boolean;
  disposed: boolean;
  disposeBinding?: () => void;
  /** Hides the secrets of the session in the output of an agent terminal. */
  scrubber?: Awaited<ReturnType<TerminalSessionSecrets["scrubber"]>>;
}

/** Options replaced by tests through {@link TerminalLiveService.configure}. */
export interface TerminalLiveServiceOptions {
  /** Backend instance (tests inject a failing or fake loader). */
  backend?: NodePtyBackend;
  /** Workspace root used when no workspace or session provides one. */
  workspaceRoot?: string;
  /** Reconnect grace in milliseconds. */
  graceMs?: number;
  /** Maximum live user terminals per session. */
  maxPerSession?: number;
  /** How long a page's stream may move nothing before it is dropped. */
  stallMs?: number;
  /** Bytes of output that may wait for a page before it is dropped. */
  stallBytes?: number;
  /**
   * Core builder of a command environment, received from the host's
   * `BundleContext.commandEnvironment`; every agent terminal gets the whole
   * server environment minus its internal names and the session secrets through
   * it. Without it an agent terminal gets no server variable.
   */
  childEnvironment?: TerminalEnvironmentBuilder;
  /**
   * Host builder of the whole server environment minus its internal names,
   * received from `BundleContext.commandEnvironment`; every user terminal gets
   * its environment through it. Without it a user terminal gets no server
   * variable.
   */
  environmentWithoutInternalNames?: TerminalWholeEnvironmentBuilder;
}

/** A page whose stream moves nothing for this long is dropped. */
const STALL_MS = 10_000;
/** Output waiting for one page before it is dropped; replays are not counted. */
const STALL_BYTES = 4 << 20;

/**
 * @description Trailing arguments that always carry a context
 * @summary Lets a synchronous service method call `logCtx` without one.
 * @param {any[]} args - trailing contextual arguments of the caller.
 * @returns {any[]} the arguments, with a new context when none was passed.
 */
export function withTerminalContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}

function clampDimension(
  value: number,
  bounds: { min: number; max: number; default: number }
): number {
  if (!Number.isFinite(value)) return bounds.default;
  return Math.min(bounds.max, Math.max(bounds.min, Math.floor(value)));
}

function isEnded(state: TerminalState): boolean {
  return state === "exited" || state === "closed";
}

function validation(message: string): TerminalError {
  return new TerminalError(message, "TerminalValidationError", 400);
}

function requireId(value: unknown, message: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw validation(message);
  }
  return value;
}

function compileNeedle(needle: string): RegExp | null {
  try {
    return new RegExp(needle);
  } catch {
    return null;
  }
}

function locateNeedle(
  transcript: string,
  needle: string,
  re: RegExp | null
): { line: number; column: number; match: string } | undefined {
  if (needle === "") return undefined;
  let hit: { index: number; text: string } | undefined;
  if (re !== null) {
    re.lastIndex = 0;
    const match = re.exec(transcript);
    hit =
      match === null ? undefined : { index: match.index, text: match[0] };
  } else {
    const index = transcript.indexOf(needle);
    hit = index === -1 ? undefined : { index, text: needle };
  }
  if (hit === undefined) return undefined;
  let line = 0;
  let lineStart = 0;
  for (let i = 0; i < hit.index; i += 1) {
    if (transcript.charCodeAt(i) === 0x0a) {
      line += 1;
      lineStart = i + 1;
    }
  }
  return { line, column: hit.index - lineStart, match: hit.text };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolvePromise) => {
    const timer = setTimeout(resolvePromise, ms);
    if (typeof timer === "object" && "unref" in timer) timer.unref();
  });
}

let idCounter = 0;

function randomId(): string {
  idCounter += 1;
  const random = Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${idCounter.toString(36)}-${random}`;
}

/**
 * @description Table of live terminals and their stream clients
 * @summary Owns the user terminal tabs and the agent terminals: limit per
 * session, reconnect grace, parked processes, bounded raw transcript for
 * replay, paced output with back-pressure, waits, pins and settings change
 * events. Processes run through the packaged persistent PTY registry over the
 * real-terminal backend; state is in memory because a process ends with its
 * server. Output and typed input are never logged.
 * @class TerminalLiveService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-terminal
 */
@service("harness-terminal-live")
export class TerminalLiveService extends Service {
  private backendInstance: NodePtyBackend | undefined;
  private registry: PtySessionService | undefined;
  private readonly terminals = new Map<string, LiveTerminalRecord>();
  private readonly clients = new Map<string, ClientConnection>();
  /** Last connection of each page still here, also while it reads no stream. */
  private readonly pages = new Map<string, ClientConnection>();
  private readonly starts = new Set<PendingStart>();
  /** Agent terminals the user closed, by id, with their session. */
  private readonly closedByUser = new Map<string, string | null>();
  private readonly overrides: TerminalLiveServiceOptions = {};

  constructor(options?: TerminalLiveServiceOptions) {
    super();
    if (options) this.configure(options);
  }

  /**
   * @description Replace testable collaborators before the engine starts
   * @param {TerminalLiveServiceOptions} options - backend, workspace root, grace and limit overrides.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {void}
   */
  configure(
    options: TerminalLiveServiceOptions,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withTerminalContext(args), this.configure);
    Object.assign(this.overrides, options);
    if (options.backend !== undefined) {
      this.backendInstance = options.backend;
      this.registry = new PtySessionService(options.backend);
    }
    log.debug("Configured terminal live service");
  }

  private limits() {
    const env = TerminalEnvironment.terminal.live;
    const number = (value: unknown, fallback: number): number => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    };
    return {
      maxPerSession:
        this.overrides.maxPerSession ??
        number(env?.maxPerSession, TERMINAL_LIVE_LIMITS.maxPerSession),
      graceMs:
        this.overrides.graceMs ??
        number(env?.graceMs, TERMINAL_LIVE_LIMITS.graceMs),
      transcriptBytes: number(
        env?.transcriptBytes,
        TERMINAL_LIVE_LIMITS.transcriptBytes
      ),
      cols: TERMINAL_LIVE_LIMITS.cols,
      rows: TERMINAL_LIVE_LIMITS.rows,
    };
  }

  private engine(): {
    backend: NodePtyBackend;
    registry: PtySessionService;
  } {
    if (!this.backendInstance) {
      this.backendInstance = new NodePtyBackend();
    }
    if (!this.registry) {
      this.registry = new PtySessionService(this.backendInstance);
    }
    return { backend: this.backendInstance, registry: this.registry };
  }

  private configuredRoot(): string {
    if (this.overrides.workspaceRoot) {
      return resolve(this.overrides.workspaceRoot);
    }
    try {
      const tools = Service.get<any>("harness-tools");
      const settings =
        typeof tools?.settings === "function" ? tools.settings() : undefined;
      if (
        typeof settings?.workspaceRoot === "string" &&
        settings.workspaceRoot.trim().length > 0
      ) {
        return resolve(settings.workspaceRoot);
      }
    } catch {
      // No tool registry in this process; fall back to the working directory.
    }
    return resolve(process.cwd());
  }

  private async shellSettings(
    ...args: MaybeContextualArg<any>
  ): Promise<{ settings: Partial<TerminalSettingsData> }> {
    try {
      const settingsService = Service.get<any>("harness-terminal-settings");
      if (settingsService && typeof settingsService.get === "function") {
        const values = await settingsService.get(...args);
        if (values && typeof values === "object") {
          return { settings: values as Partial<TerminalSettingsData> };
        }
      }
    } catch {
      // Settings service not loaded yet; use platform defaults.
    }
    return { settings: {} };
  }

  private async resolveConfiguredShell(
    ...args: MaybeContextualArg<any>
  ): Promise<{
    shell: string;
    shellName: string;
    args: string[];
    executable: string;
  }> {
    const { settings } = await this.shellSettings(...args);
    const explicit =
      typeof settings.shell === "string"
        ? unquotePath(settings.shell.trim())
        : "";
    const shell = defaultShell({ explicit: explicit || undefined });
    const configuredArgs =
      typeof settings.shellArgs === "string"
        ? splitShellArgs(settings.shellArgs.trim())
        : [];
    const argsList = shellSpawnArgs(configuredArgs);
    const executable = resolveShellExecutable(shell, { env: process.env });
    return {
      shell: executable,
      shellName: shellDisplayName(shell || executable),
      args: argsList,
      executable,
    };
  }

  /**
   * @description Report native terminal availability, shell and repair command
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalStatus>} backend status.
   */
  async status(...args: MaybeContextualArg<any>): Promise<TerminalStatus> {
    const { log } = (await this.logCtx(args, "status", true)).for(this.status);
    const { backend } = this.engine();
    const { settings } = await this.shellSettings(...args);
    const explicit =
      typeof settings.shell === "string"
        ? unquotePath(settings.shell.trim())
        : "";
    const shell = defaultShell({ explicit: explicit || undefined });
    const shellName = shellDisplayName(shell);
    const loaded = await backend.probe();
    log.debug("Terminal backend status", { available: loaded.ok, shellName });
    if (loaded.ok) return { available: true, shell, shellName };
    return {
      available: false,
      shell,
      shellName,
      cause: loaded.cause,
      command: nodePtyRepairCommand(loaded.cause),
    };
  }

  /**
   * @description Register one page stream client
   * @summary A client id is made per page and cannot be guessed, so a second stream of one id is
   * the same page connecting again: it replaces the old one, which may be a dead connection. Who
   * may connect at all is decided by the guards of every route (token, host and origin).
   * @param {string} clientId - page client id from the route.
   * @param {TerminalStreamSink} sink - stream writer for this connection.
   * @returns {void}
   */
  connect(
    clientId: string,
    sink: TerminalStreamSink,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withTerminalContext(args), this.connect);
    const previous = this.pages.get(clientId);
    if (this.clients.has(clientId)) this.cut(this.clients.get(clientId)!);
    const connection: ClientConnection = {
      clientId,
      sink,
      watched: {},
      blocked: false,
      pending: [],
      closed: false,
      parked: new Set(previous?.parked),
      waiting: 0,
    };
    this.clients.set(clientId, connection);
    this.pages.set(clientId, connection);
    connection.disposeDrain = sink.onDrain(() => this.drain(connection));
    sink.onClose(() => this.disconnect(clientId, connection));
    sink.onPageGone?.(() => this.leave(clientId, connection));
    this.writeToClient(connection, { type: "ready", client: clientId });
    void this.sendSettingsTo(connection);
    for (const terminal of this.terminals.values()) {
      if (terminal.clients.has(clientId) && terminal.transcript.length > 0) {
        this.writeToClient(connection, {
          type: "replay",
          id: terminal.id,
          data: terminal.transcript,
        });
      }
      if (terminal.clients.has(clientId)) this.refreshBackpressure(terminal);
    }
    this.emitList();
    log.debug("Terminal stream connected", { client: clientId });
  }

  private async sendSettingsTo(connection: ClientConnection): Promise<void> {
    try {
      const settingsService = Service.get<any>("harness-terminal-settings");
      if (settingsService && typeof settingsService.get === "function") {
        const settings = (await settingsService.get()) as TerminalSettingsData;
        if (!connection.closed && settings) {
          this.writeToClient(connection, { type: "settings", settings });
        }
      }
    } catch {
      // Settings service not loaded; no settings event yet.
    }
  }

  /**
   * Ends one stream without touching its terminals: a new one took its place. A page opens again a
   * stream that was dropped, so one on the connection of the tab ends instead.
   */
  private cut(connection: ClientConnection): void {
    connection.closed = true;
    connection.unwatchStall?.();
    connection.disposeDrain?.();
    connection.pending = [];
    this.clients.delete(connection.clientId);
    if (connection.sink.destroy && !connection.sink.onPageGone) connection.sink.destroy();
    else connection.sink.end?.();
  }

  /** Drops a page that does not read: it gets the replay when it comes back. */
  private drop(connection: ClientConnection): void {
    if (this.clients.get(connection.clientId) !== connection) return;
    this.disconnect(connection.clientId, connection);
    if (connection.sink.destroy) connection.sink.destroy();
    else connection.sink.end?.();
  }

  private block(connection: ClientConnection): void {
    connection.blocked = true;
    if (connection.unwatchStall) return;
    const ms = this.overrides.stallMs ?? STALL_MS;
    const stalled = () => this.drop(connection);
    if (connection.sink.watchStall) {
      connection.unwatchStall = connection.sink.watchStall(ms, stalled);
      return;
    }
    const timer = setTimeout(stalled, ms);
    if (typeof timer === "object" && "unref" in timer) timer.unref();
    connection.unwatchStall = () => clearTimeout(timer);
  }

  /** The stream of a page ended. A page still here keeps its terminals: it only does not read them now. */
  private disconnect(clientId: string, connection: ClientConnection): void {
    if (this.clients.get(clientId) !== connection) return;
    connection.closed = true;
    connection.unwatchStall?.();
    connection.disposeDrain?.();
    connection.pending = [];
    this.clients.delete(clientId);
    if (!connection.sink.onPageGone) {
      this.leave(clientId, connection);
      return;
    }
    for (const terminal of this.terminals.values()) {
      if (terminal.clients.has(clientId)) this.refreshBackpressure(terminal);
    }
  }

  /** The page is gone: the grace of its terminals starts, unless it came back on another connection. */
  private leave(clientId: string, connection: ClientConnection): void {
    this.disconnect(clientId, connection);
    if (this.pages.get(clientId) !== connection) return;
    this.pages.delete(clientId);
    for (const terminal of this.terminals.values()) {
      if (!terminal.clients.delete(clientId)) continue;
      this.handleDetached(terminal);
    }
    for (const parkedId of connection.parked) {
      const terminal = this.terminals.get(parkedId);
      if (terminal && terminal.clients.size === 0) {
        this.handleDetached(terminal);
      }
    }
    connection.parked.clear();
  }

  /**
   * @description End all waits on one terminal
   * @param {string} clientId - page client id.
   * @param {string} id - terminal id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {TerminalSkipWaitResult} number of waits skipped.
   */
  skipWait(
    clientId: string,
    id: string,
    ...args: MaybeContextualArg<any>
  ): TerminalSkipWaitResult {
    void clientId;
    this.logCtx(withTerminalContext(args), this.skipWait);
    const terminal = this.requireTerminal(id);
    let skipped = 0;
    for (const wait of terminal.waits) {
      if (!wait.skipped) {
        wait.skipped = true;
        skipped += 1;
      }
    }
    this.emitList();
    return { skipped };
  }

  /**
   * @description Attach one terminal tab, starting or reusing its shell
   * @param {string} clientId - page client id.
   * @param {TerminalAttachRequest} request - terminal id, scope and optional size.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInfo>} the attached terminal.
   */
  attach(
    clientId: string,
    request: TerminalAttachRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInfo> {
    const id = typeof request?.id === "string" ? request.id : "";
    const previous = [...this.starts]
      .filter((start) => start.id === id)
      .map((start) => start.done);
    return this.tracked(
      id,
      "user",
      typeof request?.sessionId === "string" ? request.sessionId.trim() : "",
      async (start) => {
        await Promise.allSettled(previous);
        return this.attachNow(start, clientId, request, ...args);
      }
    );
  }

  /** Runs one start, visible to close, archive and stop from this very call. */
  private tracked<T>(
    id: string,
    kind: TerminalKind,
    sessionId: string,
    run: (start: PendingStart) => Promise<T>
  ): Promise<T> {
    const start: PendingStart = {
      id,
      kind,
      sessionId: sessionId || null,
      place: null,
      cancelled: false,
      done: Promise.resolve(),
    };
    this.starts.add(start);
    const result = run(start).finally(() => this.starts.delete(start));
    start.done = result;
    return result;
  }

  /** Marks the starts that match and waits for them to end. */
  private async cancelStarts(
    matches: (start: PendingStart) => boolean
  ): Promise<void> {
    const found = [...this.starts].filter(matches);
    for (const start of found) start.cancelled = true;
    await Promise.allSettled(found.map((start) => start.done));
  }

  private assertStarting(start: PendingStart): void {
    if (start.cancelled) {
      throw new TerminalExitedError(
        `terminal "${start.id}" was closed while it started`
      );
    }
  }

  private async attachNow(
    start: PendingStart,
    clientId: string,
    request: TerminalAttachRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalInfo> {
    const { log } = (await this.logCtx(args, "attach", true)).for(
      this.attach
    );
    if (!request || typeof request !== "object") {
      throw validation("attach requires a body");
    }
    const id = requireId(request.id, "attach requires a terminal id");
    const cols =
      request.cols === undefined
        ? undefined
        : typeof request.cols === "number" && Number.isFinite(request.cols)
        ? clampDimension(request.cols, TERMINAL_LIVE_LIMITS.cols)
        : (() => {
            throw validation("attach cols must be a finite number");
          })();
    const rows =
      request.rows === undefined
        ? undefined
        : typeof request.rows === "number" && Number.isFinite(request.rows)
        ? clampDimension(request.rows, TERMINAL_LIVE_LIMITS.rows)
        : (() => {
            throw validation("attach rows must be a finite number");
          })();
    const workspaceId =
      typeof request.workspaceId === "string" &&
      request.workspaceId.trim().length > 0
        ? request.workspaceId.trim()
        : undefined;
    const sessionId =
      typeof request.sessionId === "string" &&
      request.sessionId.trim().length > 0
        ? request.sessionId.trim()
        : undefined;

    const existing = this.terminals.get(id);
    // A page only looks at an agent terminal: no attach starts or restarts a
    // process for one, and one that is gone is not replaced by a shell.
    if (existing?.kind === "agent") {
      log.debug("Terminal attached", { id, reused: true });
      return this.join(clientId, existing);
    }
    if (!existing && id.startsWith("agent-")) {
      throw new TerminalNotFoundError("terminal not found");
    }
    if (existing) {
      // Only the same tab of the same session may move a terminal to another
      // folder; anyone else, and every page on a pinned one, joins it as it is.
      const own =
        existing.pinned === null && (sessionId ?? null) === existing.sessionId;
      if (existing.pinned === null) {
        existing.sessionId ??= sessionId ?? null;
        existing.workspaceId ??= workspaceId ?? null;
      }
      const root = own
        ? (
            await this.resolveFolder(
              workspaceId ?? existing.workspaceId ?? undefined,
              sessionId,
              existing.workspaceRoot
            )
          ).root
        : existing.workspaceRoot;
      const ended = isEnded(existing.state);
      if (ended || root !== existing.workspaceRoot) {
        const previousTranscript = ended ? existing.transcript : "";
        start.sessionId = existing.sessionId;
        await this.retireTerminal(existing, ended ? "restart" : "folder changed");
        return this.createAndAttach(
          start,
          clientId,
          {
            id,
            kind: existing.kind,
            title: existing.title,
            command: existing.command,
            sessionId: existing.sessionId,
            workspaceId: existing.workspaceId,
            root,
            cols: cols ?? existing.cols,
            rows: rows ?? existing.rows,
            pinned: existing.pinned,
            createdAt: existing.createdAt,
          },
          args,
          previousTranscript
        );
      }
      log.debug("Terminal attached", { id, reused: true });
      return this.join(clientId, existing);
    }

    const resolved = await this.resolveFolder(workspaceId, sessionId);
    return this.createAndAttach(start, clientId, {
      id,
      kind: "user",
      title: "",
      command: "",
      sessionId: sessionId ?? null,
      workspaceId: workspaceId ?? resolved.workspaceId,
      root: resolved.root,
      cols: cols ?? TERMINAL_LIVE_LIMITS.cols.default,
      rows: rows ?? TERMINAL_LIVE_LIMITS.rows.default,
      pinned: null,
      createdAt: Date.now(),
    }, args);
  }

  /** Adds a page to a terminal that exists, without touching its process. */
  private join(clientId: string, record: LiveTerminalRecord): TerminalInfo {
    this.cancelGrace(record);
    if (!isEnded(record.state)) record.state = "attached";
    record.clients.add(clientId);
    const connection = this.clients.get(clientId);
    if (connection) {
      connection.parked.delete(record.id);
      this.writeToClient(connection, {
        type: "replay",
        id: record.id,
        data: record.transcript,
      });
      if (record.state === "exited") {
        this.writeToClient(connection, {
          type: "exit",
          id: record.id,
          exitCode: record.exitCode,
          signal: record.signal,
        });
      }
    }
    this.refreshBackpressure(record);
    this.emitList();
    return this.infoOf(record);
  }

  private async resolveFolder(
    workspaceId?: string,
    sessionId?: string,
    fallbackRoot?: string
  ): Promise<{ root: string; workspaceId: string | null }> {
    if (workspaceId) {
      const registry = Service.get<any>("harness-workspace-registry");
      const root = resolve(await registry.requireRoot(workspaceId));
      return { root, workspaceId };
    }
    if (sessionId) {
      try {
        const sessions = Service.get<any>("harness-sessions");
        const session =
          typeof sessions.getSession === "function"
            ? await sessions.getSession(sessionId)
            : undefined;
        const sessionWorkspace =
          typeof session?.workspaceId === "string" &&
          session.workspaceId.trim().length > 0
            ? session.workspaceId.trim()
            : undefined;
        if (sessionWorkspace) {
          const registry = Service.get<any>("harness-workspace-registry");
          const root = resolve(await registry.requireRoot(sessionWorkspace));
          return { root, workspaceId: sessionWorkspace };
        }
      } catch {
        // Unknown or unreadable session: fall back to the configured root.
      }
    }
    if (fallbackRoot) return { root: fallbackRoot, workspaceId: null };
    return { root: this.configuredRoot(), workspaceId: null };
  }

  private async createAndAttach(
    start: PendingStart,
    clientId: string,
    spec: SpawnSpec,
    args: MaybeContextualArg<any>,
    previousTranscript = ""
  ): Promise<TerminalInfo> {
    const record = await this.spawnRecord(start, spec, args);
    this.assertStarting(start);
    const limit = this.limits().transcriptBytes;
    const combined = previousTranscript + record.transcript;
    record.transcript = trimTranscript(combined, limit);
    record.clients.add(clientId);
    const connection = this.clients.get(clientId);
    connection?.parked.delete(record.id);
    if (connection && record.transcript.length > 0) {
      this.writeToClient(connection, {
        type: "replay",
        id: record.id,
        data: record.transcript,
      });
    }
    this.emitList();
    return this.infoOf(record);
  }

  private async spawnRecord(
    start: PendingStart,
    spec: SpawnSpec,
    args: MaybeContextualArg<any>,
    argvOverride?: string[]
  ): Promise<LiveTerminalRecord> {
    const limits = this.limits();
    this.assertStarting(start);
    // Counted and reserved with no await in between, so calls that arrive
    // together cannot pass the limit.
    if (spec.kind === "user" && !isBottomTerminal(spec.id)) {
      const key = this.sessionKey(spec.sessionId, spec.workspaceId);
      let active = 0;
      for (const record of this.terminals.values()) {
        if (record.kind !== "user" || isBottomTerminal(record.id)) continue;
        if (record.state === "exited" || record.state === "closed") continue;
        if (record.id === spec.id) continue;
        if (this.sessionKey(record.sessionId, record.workspaceId) !== key) {
          continue;
        }
        active += 1;
      }
      for (const other of this.starts) {
        if (other !== start && other.place === key) active += 1;
      }
      if (active >= limits.maxPerSession) {
        throw new TerminalLimitError(
          `terminal limit reached (${limits.maxPerSession}) for this session`
        );
      }
      start.place = key;
    }
    const { backend, registry } = this.engine();
    const loaded = await backend.probe();
    if (!loaded.ok) {
      throw new TerminalUnavailableError(
        `terminal support is unavailable: ${loaded.cause}. Repair: ${nodePtyRepairCommand(loaded.cause)}`
      );
    }
    let argv: string[];
    let shellName: string;
    if (argvOverride && argvOverride.length > 0) {
      argv = [...argvOverride];
      shellName = shellDisplayName(argv[0]);
    } else {
      const shell = await this.resolveConfiguredShell(...args);
      argv = [shell.executable, ...shell.args];
      shellName = shell.shellName;
    }
    // Only a terminal of the agent, and only the secrets of its own session.
    const secrets =
      spec.kind === "agent" && spec.sessionId ? this.sessionSecrets() : undefined;
    const scrubber = await secrets?.scrubber(spec.sessionId as string);
    const variables = secrets?.environment(spec.sessionId as string) ?? {};
    const env =
      spec.kind === "agent"
        ? this.agentEnvironment(variables)
        : buildTerminalEnvironment(
            process.env,
            variables,
            "user",
            this.overrides.childEnvironment,
            this.overrides.environmentWithoutInternalNames
          );
    this.assertStarting(start);
    let ptyId: string;
    try {
      const spawned = await registry.spawn(spec.id, {
        argv,
        cwd: spec.root,
        env,
        cols: spec.cols,
        rows: spec.rows,
      });
      ptyId = spawned.sessionId;
    } catch (error: unknown) {
      if (error instanceof ShellNotFoundError) throw error;
      if (error instanceof TerminalError) throw error;
      throw asTerminalError(error, "failed to start terminal");
    }
    const record: LiveTerminalRecord = {
      id: spec.id,
      kind: spec.kind,
      title: spec.title || shellName,
      command: spec.command,
      shell: argv[0],
      shellName,
      state: "attached",
      exitCode: null,
      signal: null,
      pid: undefined,
      cols: spec.cols,
      rows: spec.rows,
      workspaceId: spec.workspaceId,
      sessionId: spec.sessionId,
      workspaceRoot: spec.root,
      owner: spec.id,
      ptyId,
      transcript: "",
      clients: new Set(),
      waits: [],
      pinned: spec.pinned,
      createdAt: spec.createdAt,
      paused: false,
      disposed: false,
      scrubber,
    };
    if (start.cancelled) {
      await registry.kill(record.owner, ptyId, "closed while starting");
      this.assertStarting(start);
    }
    this.terminals.set(record.id, record);
    start.place = null;
    record.disposeBinding = backend.bind(ptyId, {
      onData: (data) => this.handleData(record, data),
      onExit: (info) => this.handleExit(record, info.exitCode, info.signal),
    });
    try {
      const info = registry.snapshot(record.owner, ptyId);
      if (info.pid !== undefined) record.pid = info.pid;
    } catch {
      // The snapshot is informational only.
    }
    if (spec.command !== "") {
      try {
        await registry.write(record.owner, ptyId, `${spec.command}\r`);
      } catch {
        // A command that fails to write surfaces through the process exit.
      }
    }
    return record;
  }

  /**
   * @description Environment of an agent terminal: the whole environment minus
   * the internal names, the terminal variables and its session secrets
   * @summary Calls the core builder the bundle hands in `childEnvironment` with an empty
   * filter, so every server variable except the internal names reaches the terminal, with the
   * terminal variables and the session secrets as explicit entries. Without that builder it fails
   * closed: only those explicit entries reach the program, no variable of the server.
   * @param {NodeJS.ProcessEnv} overrides - secret answers of the session.
   * @returns {NodeJS.ProcessEnv} the environment of the agent terminal.
   */
  private agentEnvironment(overrides: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    const explicit = terminalEnvironmentOverrides(overrides);
    const childEnvironment = this.overrides.childEnvironment;
    if (!childEnvironment) {
      const result: NodeJS.ProcessEnv = {};
      for (const [key, value] of Object.entries(explicit)) {
        if (value !== undefined) result[key] = value;
      }
      return result;
    }
    return childEnvironment(explicit, { source: process.env, filter: [] });
  }

  private sessionSecrets(): TerminalSessionSecrets | undefined {
    try {
      return Service.get<TerminalSessionSecrets & Service>("harness-session-secrets");
    } catch {
      // No store in this process, so no secret either.
      return undefined;
    }
  }

  private sessionKey(sessionId: string | null, workspaceId: string | null) {
    return sessionId ?? `workspace:${workspaceId ?? ""}`;
  }

  private handleData(record: LiveTerminalRecord, output: string): void {
    if (record.disposed) return;
    const data = record.scrubber ? record.scrubber.push(output) : output;
    if (data.length > 0) this.publishData(record, data);
  }

  private publishData(record: LiveTerminalRecord, data: string): void {
    record.transcript = trimTranscript(
      record.transcript + data,
      this.limits().transcriptBytes
    );
    const event: TerminalStreamEvent = { type: "data", id: record.id, data };
    for (const clientId of record.clients) {
      const connection = this.clients.get(clientId);
      if (!connection || connection.closed) continue;
      this.writeToClient(connection, event);
    }
    this.refreshBackpressure(record);
  }

  private handleExit(
    record: LiveTerminalRecord,
    exitCode: number | null,
    signal: string | null
  ): void {
    if (record.disposed) return;
    const rest = record.scrubber?.flush();
    if (rest) this.publishData(record, rest);
    record.state = "exited";
    record.exitCode = exitCode;
    record.signal = signal;
    this.cancelGrace(record);
    this.setPaused(record, false);
    const event: TerminalStreamEvent = {
      type: "exit",
      id: record.id,
      exitCode,
      signal,
    };
    for (const clientId of record.clients) {
      const connection = this.clients.get(clientId);
      if (connection && !connection.closed) {
        this.writeToClient(connection, event);
      }
    }
    this.emitList();
  }

  private setPaused(record: LiveTerminalRecord, paused: boolean): void {
    if (record.state === "exited" || record.state === "closed") {
      record.paused = false;
      return;
    }
    if (paused === record.paused) return;
    record.paused = paused;
    const { backend } = this.engine();
    if (paused) backend.pause(record.ptyId);
    else backend.resume(record.ptyId);
  }

  /** Pauses the program only while every page that shows it is behind. */
  private refreshBackpressure(record: LiveTerminalRecord): void {
    if (record.state === "exited" || record.state === "closed") return;
    const readers = [...record.clients]
      .map((clientId) => this.clients.get(clientId))
      .filter((connection) => connection && !connection.closed);
    this.setPaused(
      record,
      readers.length > 0 && readers.every((connection) => connection!.blocked)
    );
  }

  private writeToClient(
    connection: ClientConnection,
    event: TerminalStreamEvent
  ): boolean {
    if (connection.closed) return true;
    if (connection.blocked) {
      connection.pending.push(event);
      if (event.type === "data") {
        connection.waiting += event.data.length;
        if (connection.waiting > (this.overrides.stallBytes ?? STALL_BYTES)) {
          // After the loop that is writing, which walks the pages of a terminal.
          queueMicrotask(() => this.drop(connection));
        }
      }
      return false;
    }
    const ok = connection.sink.send(event);
    if (!ok) this.block(connection);
    return ok;
  }

  private drain(connection: ClientConnection): void {
    if (connection.closed) return;
    connection.blocked = false;
    connection.unwatchStall?.();
    connection.unwatchStall = undefined;
    while (connection.pending.length > 0 && !connection.blocked) {
      const event = connection.pending.shift() as TerminalStreamEvent;
      if (event.type === "data") connection.waiting -= event.data.length;
      const ok = connection.sink.send(event);
      if (!ok) this.block(connection);
    }
    for (const terminal of this.terminals.values()) {
      if (terminal.clients.has(connection.clientId)) {
        this.refreshBackpressure(terminal);
      }
    }
  }

  private handleDetached(terminal: LiveTerminalRecord): void {
    if (terminal.clients.size > 0) {
      this.refreshBackpressure(terminal);
      return;
    }
    this.refreshBackpressure(terminal);
    if (terminal.state === "attached") {
      if (terminal.kind === "agent") return;
      this.startGrace(terminal);
    } else if (
      terminal.state === "parked" &&
      terminal.sessionId === null &&
      terminal.kind === "user"
    ) {
      this.startGrace(terminal);
    }
  }

  private startGrace(record: LiveTerminalRecord): void {
    if (record.state === "exited" || record.state === "closed") return;
    this.cancelGrace(record);
    record.state = "grace";
    const timer = setTimeout(() => {
      record.graceTimer = undefined;
      if (record.state === "grace" && record.clients.size === 0) {
        void this.killTerminal(record, "reconnect grace expired");
      }
    }, this.limits().graceMs);
    if (typeof timer === "object" && "unref" in timer) timer.unref();
    record.graceTimer = timer;
    this.emitList();
  }

  private cancelGrace(record: LiveTerminalRecord): void {
    if (record.graceTimer) clearTimeout(record.graceTimer);
    record.graceTimer = undefined;
  }

  /**
   * @description Write raw input to one terminal
   * @param {string} clientId - page client id.
   * @param {string} id - terminal id.
   * @param {string} data - raw input bytes.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>} resolves once accepted.
   */
  async input(
    clientId: string,
    id: string,
    data: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    void clientId;
    const { log } = (await this.logCtx(args, "input", true)).for(this.input);
    requireId(id, "input requires a terminal id");
    if (typeof data !== "string") {
      throw validation("input requires a string data field");
    }
    const record = this.requireTerminal(id);
    if (isEnded(record.state)) {
      throw new TerminalExitedError(`terminal "${id}" has exited`);
    }
    const { registry } = this.engine();
    try {
      await registry.write(record.owner, record.ptyId, data);
      log.debug("Terminal input accepted", { id, bytes: data.length });
    } catch (error: unknown) {
      const state = record.state as TerminalState;
      if (state === "exited" || state === "closed") {
        throw new TerminalExitedError(`terminal "${id}" has exited`);
      }
      throw asTerminalError(error, "failed to write terminal input");
    }
  }

  /**
   * @description Resize one terminal and return the clamped dimensions
   * @param {string} clientId - page client id.
   * @param {string} id - terminal id.
   * @param {number} cols - requested columns.
   * @param {number} rows - requested rows.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalResizeResult>} applied dimensions.
   */
  async resize(
    clientId: string,
    id: string,
    cols: number,
    rows: number,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalResizeResult> {
    void clientId;
    const { log } = (await this.logCtx(args, "resize", true)).for(this.resize);
    requireId(id, "resize requires a terminal id");
    if (
      typeof cols !== "number" ||
      !Number.isFinite(cols) ||
      cols <= 0 ||
      typeof rows !== "number" ||
      !Number.isFinite(rows) ||
      rows <= 0
    ) {
      throw validation("resize requires positive finite cols and rows");
    }
    const limits = this.limits();
    const nextCols = clampDimension(cols, limits.cols);
    const nextRows = clampDimension(rows, limits.rows);
    const record = this.requireTerminal(id);
    record.cols = nextCols;
    record.rows = nextRows;
    if (record.state !== "exited" && record.state !== "closed") {
      const { registry } = this.engine();
      try {
        registry.resize(record.owner, record.ptyId, nextCols, nextRows);
      } catch {
        // A resize racing process teardown is ignored.
      }
    }
    log.debug("Terminal resized", { id, cols: nextCols, rows: nextRows });
    return { cols: nextCols, rows: nextRows };
  }

  /**
   * @description Park one terminal so it lives without an attached client
   * @param {string} clientId - page client id.
   * @param {string} id - terminal id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {void}
   */
  park(
    clientId: string,
    id: string,
    ...args: MaybeContextualArg<any>
  ): void {
    this.logCtx(withTerminalContext(args), this.park);
    if (typeof id !== "string" || id.trim().length === 0) {
      throw new TerminalNotFoundError("terminal not found");
    }
    const record = this.requireTerminal(id);
    record.clients.delete(clientId);
    this.pages.get(clientId)?.parked.add(id);
    this.dropPendingFor(clientId, id);
    this.cancelGrace(record);
    if (record.clients.size === 0 && record.state === "attached") {
      record.state = "parked";
    }
    this.refreshBackpressure(record);
    this.emitList();
  }

  /**
   * @description Read what a terminal printed without attaching a page to its shell
   * @summary Lets a reload show a program that already ended as read-only output instead of
   * starting a fresh shell. Unknown ids answer as not found.
   * @param {string} clientId - page client id.
   * @param {string} id - terminal id.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @returns {TerminalTranscript} the terminal description and its kept transcript.
   */
  transcript(
    clientId: string,
    id: string,
    ...args: MaybeContextualArg<any>
  ): TerminalTranscript {
    void clientId;
    this.logCtx(withTerminalContext(args), this.transcript);
    requireId(id, "transcript requires a terminal id");
    const record = this.requireTerminal(id);
    return { info: this.infoOf(record), transcript: record.transcript };
  }

  /**
   * @description Close one terminal and kill its process
   * @param {string} clientId - page client id.
   * @param {string} id - terminal id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>} resolves once closed; unknown ids are a no-op.
   */
  async close(
    clientId: string,
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    void clientId;
    const { log } = (await this.logCtx(args, "close", true)).for(this.close);
    if (typeof id !== "string" || id.trim().length === 0) return;
    const starting = this.cancelStarts((start) => start.id === id);
    const record = this.terminals.get(id);
    if (record?.kind === "agent") this.closedByUser.set(id, record.sessionId);
    if (record) await this.killTerminal(record, "closed by user");
    await starting;
    if (!record) return;
    log.debug("Terminal closed", { id });
  }

  /**
   * @description Close every terminal of one archived session
   * @summary The terminal of the bottom part belongs to the workspace and keeps running.
   * @param {string} sessionId - archived session id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>} resolves once closed.
   */
  async closeSessionTerminals(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "closeSessionTerminals", true)).for(
      this.closeSessionTerminals
    );
    const starting = this.cancelStarts(
      (start) => start.sessionId === sessionId && !isBottomTerminal(start.id)
    );
    const targets = [...this.terminals.values()].filter(
      (record) => record.sessionId === sessionId && !isBottomTerminal(record.id)
    );
    for (const record of targets) {
      await this.killTerminal(record, "session archived");
    }
    await starting;
    if (targets.length > 0) {
      log.debug("Closed terminals of archived session", {
        sessionId,
        count: targets.length,
      });
    }
  }

  /**
   * @description Close every agent-owned terminal
   * @param {string} [reason] - close reason.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>} resolves once closed.
   */
  async closeAgentTerminals(
    reason = "agent tools disabled",
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "closeAgentTerminals", true)).for(
      this.closeAgentTerminals
    );
    const starting = this.cancelStarts((start) => start.kind === "agent");
    const targets = [...this.terminals.values()].filter(
      (record) => record.kind === "agent"
    );
    for (const record of targets) {
      await this.killTerminal(record, reason);
    }
    await starting;
    if (targets.length > 0) {
      log.debug("Closed agent terminals", { count: targets.length });
    }
  }

  /**
   * @description Store the scope a page is watching and send its list
   * @param {string} clientId - page client id.
   * @param {TerminalWatchRequest} request - watched workspace and session.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {void}
   */
  watch(
    clientId: string,
    request: TerminalWatchRequest,
    ...args: MaybeContextualArg<any>
  ): void {
    this.logCtx(withTerminalContext(args), this.watch);
    if (!request || typeof request !== "object") {
      throw validation("watch requires a body");
    }
    for (const field of ["workspaceId", "sessionId"] as const) {
      const value = (request as Record<string, unknown>)[field];
      if (value !== undefined && value !== null && typeof value !== "string") {
        throw validation(`${field} must be a string`);
      }
    }
    const connection = this.clients.get(clientId);
    if (!connection) return;
    connection.watched = {
      ...(typeof request.workspaceId === "string" &&
      request.workspaceId.trim().length > 0
        ? { workspaceId: request.workspaceId.trim() }
        : {}),
      ...(typeof request.sessionId === "string" &&
      request.sessionId.trim().length > 0
        ? { sessionId: request.sessionId.trim() }
        : {}),
    };
    this.emitListTo(connection);
  }

  /**
   * @description Pin or unpin one terminal
   * @param {string} clientId - page client id.
   * @param {string} id - terminal id.
   * @param {TerminalPinScope | null} scope - pin scope or `null`.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {TerminalInfo} the terminal after the change.
   */
  pin(
    clientId: string,
    id: string,
    scope: TerminalPinScope | null,
    ...args: MaybeContextualArg<any>
  ): TerminalInfo {
    void clientId;
    this.logCtx(withTerminalContext(args), this.pin);
    if (scope !== null && scope !== "workspace" && scope !== "global") {
      throw validation("pin scope must be workspace, global or null");
    }
    const record = this.requireTerminal(id);
    record.pinned = scope;
    this.emitList();
    return this.infoOf(record);
  }

  /**
   * @description Push settings to every open stream
   * @param {TerminalSettingsData} settings - current settings.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {void}
   */
  settingsChanged(
    settings: TerminalSettingsData,
    ...args: MaybeContextualArg<any>
  ): void {
    this.logCtx(withTerminalContext(args), this.settingsChanged);
    for (const connection of this.clients.values()) {
      if (!connection.closed) {
        this.writeToClient(connection, { type: "settings", settings });
      }
    }
  }

  private requireTerminal(id: string): LiveTerminalRecord {
    const record = typeof id === "string" ? this.terminals.get(id) : undefined;
    if (!record) throw new TerminalNotFoundError("terminal not found");
    return record;
  }

  private infoOf(record: LiveTerminalRecord): TerminalInfo {
    const active = record.waits[record.waits.length - 1];
    const waiting: TerminalWaiting | null = active
      ? { needle: active.needle, since: active.since }
      : null;
    return {
      id: record.id,
      kind: record.kind,
      title: record.title,
      command: record.command,
      shell: record.shell,
      shellName: record.shellName,
      state: record.state,
      exitCode: record.exitCode,
      signal: record.signal,
      ...(record.pid !== undefined ? { pid: record.pid } : {}),
      cols: record.cols,
      rows: record.rows,
      workspaceId: record.workspaceId,
      sessionId: record.sessionId,
      pinned: record.pinned,
      waiting,
      createdAt: record.createdAt,
    };
  }

  /**
   * @description Terminals visible to a watched scope
   * @param {object} watched - watched workspace and session.
   * @returns {TerminalInfo[]} visible terminals, oldest first.
   */
  private visible(
    watched: { workspaceId?: string; sessionId?: string },
    ...args: MaybeContextualArg<any>
  ): TerminalInfo[] {
    void args;
    const out: TerminalInfo[] = [];
    for (const record of this.terminals.values()) {
      if (record.state === "closed") continue;
      let visible = false;
      if (record.pinned === "global") visible = true;
      else if (
        record.pinned === "workspace" &&
        watched.workspaceId !== undefined &&
        record.workspaceId === watched.workspaceId
      ) {
        visible = true;
      } else if (
        watched.sessionId !== undefined &&
        record.sessionId === watched.sessionId
      ) {
        visible = true;
      } else if (
        watched.sessionId === undefined &&
        record.sessionId === null &&
        (watched.workspaceId === undefined ||
          record.workspaceId === watched.workspaceId)
      ) {
        visible = true;
      }
      if (visible) out.push(this.infoOf(record));
    }
    return out.sort((a, b) => a.createdAt - b.createdAt);
  }

  private emitList(): void {
    for (const connection of this.clients.values()) {
      if (!connection.closed) this.emitListTo(connection);
    }
  }

  private emitListTo(connection: ClientConnection): void {
    const event: TerminalStreamEvent = {
      type: "list",
      terminals: this.visible(connection.watched),
      limit: this.limits().maxPerSession,
      ...(connection.watched.workspaceId
        ? { workspaceId: connection.watched.workspaceId }
        : {}),
      ...(connection.watched.sessionId
        ? { sessionId: connection.watched.sessionId }
        : {}),
    };
    this.writeToClient(connection, event);
  }

  private dropPendingFor(clientId: string, terminalId: string): void {
    const connection = this.clients.get(clientId);
    if (!connection) return;
    connection.pending = connection.pending.filter((event) => {
      if (event.type === "data" || event.type === "replay" || event.type === "exit") {
        if (event.id !== terminalId) return true;
        if (event.type === "data") connection.waiting -= event.data.length;
        return false;
      }
      return true;
    });
  }

  private async retireTerminal(
    record: LiveTerminalRecord,
    reason: string
  ): Promise<void> {
    this.cancelGrace(record);
    record.disposed = true;
    record.state = "closed";
    record.clients.clear();
    record.disposeBinding?.();
    record.disposeBinding = undefined;
    this.terminals.delete(record.id);
    const { registry } = this.engine();
    try {
      await registry.kill(record.owner, record.ptyId, reason);
    } catch {
      // The process is already gone.
    }
    this.emitList();
  }

  private async killTerminal(
    record: LiveTerminalRecord,
    reason: string
  ): Promise<void> {
    this.cancelGrace(record);
    record.disposed = true;
    record.state = "closed";
    record.clients.clear();
    this.setPaused(record, false);
    record.disposeBinding?.();
    record.disposeBinding = undefined;
    this.terminals.delete(record.id);
    for (const wait of record.waits) wait.skipped = true;
    const event: TerminalStreamEvent = {
      type: "exit",
      id: record.id,
      exitCode: record.exitCode,
      signal: record.signal,
    };
    for (const connection of this.clients.values()) {
      if (!connection.closed) this.writeToClient(connection, event);
    }
    const { registry } = this.engine();
    try {
      await registry.kill(record.owner, record.ptyId, reason);
    } catch {
      // The process is already gone.
    }
    this.emitList();
  }

  /**
   * @description Resolve the shell and arguments of a new terminal
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<string[]>} executable followed by its spawn arguments.
   */
  async resolveShellArgv(
    ...args: MaybeContextualArg<any>
  ): Promise<string[]> {
    (await this.logCtx(args, "resolveShellArgv", true)).for(this.resolveShellArgv);
    const shell = await this.resolveConfiguredShell(...args);
    return [shell.executable, ...shell.args];
  }

  /**
   * @description Open one agent-owned terminal and run its command
   * @param {string} sessionId - durable session owning the terminal.
   * @param {object} options - title, command, optional argv override and grid size.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalInfo>} the opened terminal.
   */
  createAgentTerminal(
    sessionId: string,
    options: {
      title: string;
      command: string;
      argv?: readonly string[];
      cols?: number;
      rows?: number;
      workspaceRoot?: string;
    },
    ...args: MaybeContextualArg<any>[]
  ): Promise<TerminalInfo> {
    const id = `agent-${randomId()}`;
    return this.tracked(id, "agent", sessionId, (start) =>
      this.createAgentNow(start, sessionId, options, ...args)
    );
  }

  private async createAgentNow(
    start: PendingStart,
    sessionId: string,
    options: Parameters<TerminalLiveService["createAgentTerminal"]>[1],
    ...args: MaybeContextualArg<any>[]
  ): Promise<TerminalInfo> {
    const { log } = (await this.logCtx(args, "createAgentTerminal", true)).for(
      this.createAgentTerminal
    );
    const { id } = start;
    const resolved = await this.resolveFolder(
      undefined,
      sessionId,
      options.workspaceRoot
    );
    const record = await this.spawnRecord(
      start,
      {
        id,
        kind: "agent",
        title: options.title,
        command: options.command,
        sessionId,
        workspaceId: resolved.workspaceId,
        root: resolved.root,
        cols: clampDimension(
          options.cols ?? TERMINAL_LIVE_LIMITS.cols.default,
          TERMINAL_LIVE_LIMITS.cols
        ),
        rows: clampDimension(
          options.rows ?? TERMINAL_LIVE_LIMITS.rows.default,
          TERMINAL_LIVE_LIMITS.rows
        ),
        pinned: null,
        createdAt: Date.now(),
      },
      args,
      options.argv ? [...options.argv] : undefined
    );
    this.emitList();
    log.debug("Agent terminal created", { id });
    return this.infoOf(record);
  }

  /**
   * @description List the agent terminals of one session
   * @param {string} sessionId - durable session id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {TerminalInfo[]} agent terminals of that session, oldest first.
   */
  agentList(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): TerminalInfo[] {
    this.logCtx(withTerminalContext(args), this.agentList);
    return [...this.terminals.values()]
      .filter(
        (record) => record.kind === "agent" && record.sessionId === sessionId
      )
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((record) => this.infoOf(record));
  }

  private requireAgent(sessionId: string, id: string): LiveTerminalRecord {
    const record = typeof id === "string" ? this.terminals.get(id) : undefined;
    if (!record && this.closedByUser.get(id) === sessionId) {
      throw new TerminalExitedError(`terminal "${id}" was closed by the user`);
    }
    if (!record || record.kind !== "agent" || record.sessionId !== sessionId) {
      throw new TerminalNotFoundError("terminal not found");
    }
    return record;
  }

  /**
   * @description Write text to an agent-owned terminal
   * @param {string} sessionId - durable session id.
   * @param {string} id - agent terminal id.
   * @param {string} text - text to write.
   * @param {boolean} [submit] - append a carriage return; defaults to `false`.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<number>} UTF-8 byte count written.
   */
  async agentSend(
    sessionId: string,
    id: string,
    text: string,
    submit = false,
    ...args: MaybeContextualArg<any>
  ): Promise<number> {
    (await this.logCtx(args, "agentSend", true)).for(this.agentSend);
    const record = this.requireAgent(sessionId, id);
    if (isEnded(record.state)) {
      throw new TerminalExitedError(`terminal "${id}" has exited`);
    }
    const payload = submit ? `${text}\r` : text;
    const { registry } = this.engine();
    try {
      await registry.write(record.owner, record.ptyId, payload);
    } catch (error: unknown) {
      if (isEnded(record.state)) {
        throw new TerminalExitedError(`terminal "${id}" has exited`);
      }
      throw asTerminalError(error, "failed to write terminal input");
    }
    return Buffer.byteLength(payload, "utf8");
  }

  /**
   * @description Read one line page of an agent terminal's retained transcript
   * @param {string} sessionId - durable session id.
   * @param {string} id - agent terminal id.
   * @param {number} [offset] - 0-based line offset; negative reads from the end.
   * @param {number} [count] - maximum lines; defaults to and capped at 500.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {object} the page and its line bounds.
   */
  agentRead(
    sessionId: string,
    id: string,
    offset?: number,
    count?: number,
    ...args: MaybeContextualArg<any>
  ): {
    text: string;
    totalLines: number;
    lineBegin: number;
    lineEnd: number;
  } {
    this.logCtx(withTerminalContext(args), this.agentRead);
    const record = this.requireAgent(sessionId, id);
    const lines = record.transcript.split("\n");
    const totalLines = lines.length;
    const pageSize = Math.max(1, Math.min(count ?? 500, 500));
    let start: number;
    if (offset === undefined || offset === 0) start = 0;
    else if (offset < 0) start = Math.max(0, totalLines + offset);
    else start = Math.min(offset, totalLines);
    const end = Math.min(start + pageSize, totalLines);
    return {
      text: lines.slice(start, end).join("\n"),
      totalLines,
      lineBegin: start,
      lineEnd: end,
    };
  }

  /**
   * @description Resize an agent-owned terminal, clamped to 2..1024
   * @param {string} sessionId - durable session id.
   * @param {string} id - agent terminal id.
   * @param {number} cols - requested columns.
   * @param {number} rows - requested rows.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {{ cols: number; rows: number }} applied dimensions.
   */
  agentResize(
    sessionId: string,
    id: string,
    cols: number,
    rows: number,
    ...args: MaybeContextualArg<any>
  ): { cols: number; rows: number } {
    this.logCtx(withTerminalContext(args), this.agentResize);
    const record = this.requireAgent(sessionId, id);
    const nextCols = clampDimension(cols, TERMINAL_LIVE_LIMITS.cols);
    const nextRows = clampDimension(rows, TERMINAL_LIVE_LIMITS.rows);
    record.cols = nextCols;
    record.rows = nextRows;
    if (!isEnded(record.state)) {
      const { registry } = this.engine();
      try {
        registry.resize(record.owner, record.ptyId, nextCols, nextRows);
      } catch {
        // A resize racing process teardown is ignored.
      }
    }
    return { cols: nextCols, rows: nextRows };
  }

  /**
   * @description Deliver a signal to an agent terminal's foreground program
   * @param {string} sessionId - durable session id.
   * @param {string} id - agent terminal id.
   * @param {string} signal - POSIX signal name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>} resolves once delivered or ignored after exit.
   */
  async agentSignal(
    sessionId: string,
    id: string,
    signal: "SIGINT" | "SIGTERM" | "SIGKILL" | "SIGHUP" | "SIGTSTP",
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    (await this.logCtx(args, "agentSignal", true)).for(this.agentSignal);
    const record = this.requireAgent(sessionId, id);
    if (isEnded(record.state)) return;
    const { registry } = this.engine();
    try {
      await registry.signal(record.owner, record.ptyId, signal);
    } catch {
      // The process may already be gone; the exit event follows.
    }
  }

  /**
   * @description Close an agent-owned terminal and return whether one existed
   * @param {string} sessionId - durable session id.
   * @param {string} id - agent terminal id.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<boolean>} `true` once the terminal is closed.
   */
  async agentClose(
    sessionId: string,
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean> {
    (await this.logCtx(args, "agentClose", true)).for(this.agentClose);
    const record = this.requireAgent(sessionId, id);
    await this.killTerminal(record, "agent closed");
    return true;
  }

  /**
   * @description Wait for a pattern in an agent terminal's retained transcript
   * @param {string} sessionId - durable session id.
   * @param {string} id - agent terminal id.
   * @param {string} needle - pattern to wait for (regex, literal fallback).
   * @param {number} [timeoutMs] - maximum wait; default 10000, minimum 100.
   * @param {AbortSignal} [signal] - caller cancellation.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalWaitResult>} found, timeout, exited or skipped.
   */
  async agentWaitFor(
    sessionId: string,
    id: string,
    needle: string,
    timeoutMs = 10_000,
    signal?: AbortSignal,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalWaitResult> {
    (await this.logCtx(args, "agentWaitFor", true)).for(this.agentWaitFor);
    if (typeof needle !== "string" || needle.length === 0) {
      throw validation("needle must be a non-empty string");
    }
    const record = this.requireAgent(sessionId, id);
    const timeout = Math.max(
      100,
      Math.floor(Number.isFinite(timeoutMs) ? timeoutMs : 10_000)
    );
    const start = Date.now();
    const deadline = start + timeout;
    const re = compileNeedle(needle);
    if (isEnded(record.state)) {
      return {
        kind: "exited",
        needle,
        exitCode: record.exitCode,
        signal: record.signal,
      };
    }
    const firstHit = locateNeedle(record.transcript, needle, re);
    if (firstHit !== undefined) {
      return {
        kind: "found",
        needle,
        line: firstHit.line,
        column: firstHit.column,
        match: firstHit.match,
        elapsedMs: Date.now() - start,
      };
    }
    const wait: TerminalWaitRecord = { needle, since: start, skipped: false };
    record.waits.push(wait);
    this.emitList();
    try {
      for (;;) {
        if (signal?.aborted) signal.throwIfAborted();
        // The same answer as the agent's next call would get.
        if (this.closedByUser.has(id)) this.requireAgent(sessionId, id);
        if (isEnded(record.state)) {
          return {
            kind: "exited",
            needle,
            exitCode: record.exitCode,
            signal: record.signal,
          };
        }
        if (wait.skipped) return { kind: "skipped", needle };
        const hit = locateNeedle(record.transcript, needle, re);
        if (hit !== undefined) {
          return {
            kind: "found",
            needle,
            line: hit.line,
            column: hit.column,
            match: hit.match,
            elapsedMs: Date.now() - start,
          };
        }
        if (Date.now() >= deadline) {
          return {
            kind: "timeout",
            needle,
            timeoutMs: timeout,
            totalLines: record.transcript.split("\n").length,
          };
        }
        await delay(25);
      }
    } finally {
      const index = record.waits.indexOf(wait);
      if (index !== -1) record.waits.splice(index, 1);
      this.emitList();
    }
  }

  /**
   * @description Close every terminal, end every stream and dispose the registry
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>} resolves once everything closed.
   */
  async dispose(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "dispose", true)).for(this.dispose);
    const starting = this.cancelStarts(() => true);
    await Promise.all(
      [...this.terminals.values()].map((record) =>
        this.killTerminal(record, "plugin stopped")
      )
    );
    await starting;
    for (const connection of this.clients.values()) {
      connection.closed = true;
      connection.unwatchStall?.();
      connection.disposeDrain?.();
      connection.sink.end?.();
    }
    this.clients.clear();
    this.pages.clear();
    const registry = this.registry;
    this.registry = undefined;
    try {
      await registry?.dispose();
    } catch {
      // Nothing left to dispose.
    }
    log.debug("Terminal live service disposed");
  }
}
