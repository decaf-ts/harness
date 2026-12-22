import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import { TerminalError, asTerminalError } from "../../shared/errors";
import type {
  TerminalPtyAckFrame,
  TerminalPtyInfo,
  TerminalPtyOutputFrame,
  TerminalPtySnapshotFrame,
  TerminalPtyStateFrame,
  TerminalPtyStatus,
} from "../../shared/contracts";
import type {
  TerminalPtyRuntime,
  TerminalPtyRuntimeLoader,
  TerminalPtySpawnRequest,
} from "./types";

function toStatus(status: {
  kind: "running" | "exited";
  exitCode?: number | null;
  signal?: NodeJS.Signals | null;
}): TerminalPtyStatus {
  if (status.kind === "running") {
    return { kind: "running", state: "running" };
  }
  return {
    kind: "exited",
    state: "exited",
    exitCode: status.exitCode ?? null,
    signal: status.signal ?? null,
  };
}

function toInfo(session: {
  sessionId: string;
  name?: string;
  type: string;
  pid?: number;
  status: {
    kind: "running" | "exited";
    exitCode?: number | null;
    signal?: NodeJS.Signals | null;
  };
}): TerminalPtyInfo {
  return {
    sessionId: session.sessionId,
    type: session.type,
    ...(session.name !== undefined ? { name: session.name } : {}),
    ...(session.pid !== undefined ? { pid: session.pid } : {}),
    status: toStatus(session.status),
  };
}

function writable(info: TerminalPtyInfo): boolean {
  return info.status.kind === "running";
}

function invalid(message: string): TerminalError {
  return new TerminalError(message, "TerminalValidationError", 400);
}

function requireSessionId(id: unknown): string {
  if (typeof id !== "string" || id.trim().length === 0) {
    throw invalid("PTY session id must be a non-empty string");
  }
  return id;
}

function requireOwner(owner: unknown): string {
  if (typeof owner !== "string" || owner.trim().length === 0) {
    throw invalid("PTY owner must be a non-empty string");
  }
  return owner;
}

/**
 * Load the packaged PTY registry from `@decaf-ts/integrations`.
 *
 * The specifier stays a string literal: the plugin loader rewrites literal
 * imports only, and the plugin runs from a module-cache snapshot where a bare
 * specifier held in a variable cannot be resolved.
 */
export async function loadPackagedTerminalPtyRuntime(): Promise<TerminalPtyRuntime> {
  const specifier = "@decaf-ts/integrations";
  let module: Record<string, unknown>;
  try {
    module = (await import("@decaf-ts/integrations")) as unknown as Record<
      string,
      unknown
    >;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new TerminalError(
      `failed to load the packaged PTY registry from ${specifier}: ${detail}`,
      "TerminalPtyUnavailableError",
      500
    );
  }
  const Constructor = module.PtySessionService;
  if (typeof Constructor !== "function") {
    throw new TerminalError(
      `${specifier} does not export the PTY registry (PtySessionService)`,
      "TerminalPtyUnavailableError",
      500
    );
  }
  const factory = module.createShellPtyBackend;
  const backend =
    typeof factory === "function" ? (factory as () => unknown)() : undefined;
  return new (Constructor as new (backend?: unknown) => TerminalPtyRuntime)(
    backend
  );
}

/**
 * Terminal-plugin PTY parity service.
 *
 * Owns the controller-facing frame projection over one owner-scoped persistent
 * PTY registry. The owner is the trusted request identity resolved by the
 * controller; every operation is delegated to the runtime with that exact
 * owner so a session id from another owner is never observable.
 */
@service("harness-terminal-pty")
export class TerminalPtyService extends Service {
  private loader: TerminalPtyRuntimeLoader = loadPackagedTerminalPtyRuntime;
  private runtimePromise: Promise<TerminalPtyRuntime> | undefined;

  constructor(loader?: TerminalPtyRuntimeLoader) {
    super();
    if (loader !== undefined) this.loader = loader;
  }

  private runtime(): Promise<TerminalPtyRuntime> {
    if (!this.runtimePromise) {
      this.runtimePromise = this.loader();
    }
    return this.runtimePromise;
  }

  /** Open a new persistent session and return its initial snapshot frame. */
  async open(
    owner: string,
    request: TerminalPtySpawnRequest = {}
  ): Promise<TerminalPtySnapshotFrame> {
    const scoped = requireOwner(owner);
    try {
      const session = await (await this.runtime()).spawn(scoped, request);
      const info = toInfo(session);
      return {
        type: "snapshot",
        sequence: 0,
        screen: session.motd ?? "",
        lines:
          session.motd === undefined || session.motd.length === 0
            ? []
            : session.motd.split("\n"),
        totalLines:
          session.motd === undefined || session.motd.length === 0
            ? 0
            : session.motd.split("\n").length,
        info,
        writable: writable(info),
        ...(session.motd !== undefined ? { motd: session.motd } : {}),
      };
    } catch (error: unknown) {
      throw asTerminalError(error, "failed to open PTY session");
    }
  }

  /** List sessions visible to one owner. */
  async list(owner: string): Promise<TerminalPtyInfo[]> {
    const scoped = requireOwner(owner);
    const sessions = await (await this.runtime()).list(scoped);
    return sessions.map(toInfo);
  }

  /** Read one session snapshot. */
  async snapshot(owner: string, id: string): Promise<TerminalPtySnapshotFrame> {
    return this.reconnect(owner, id);
  }

  /** Reconnect to a session, returning a complete bounded screen. */
  async reconnect(owner: string, id: string): Promise<TerminalPtySnapshotFrame> {
    const scoped = requireOwner(owner);
    const sessionId = requireSessionId(id);
    const runtime = await this.runtime();
    const screen = runtime.screen(scoped, sessionId);
    const info = this.infoOf(runtime, scoped, sessionId, screen.status);
    return {
      type: "snapshot",
      sequence: screen.sequence,
      screen: screen.screen,
      lines: screen.lines,
      totalLines: screen.totalLines,
      info,
      writable: writable(info),
    };
  }

  /** Read one newest-relative scrollback page as an output frame. */
  async read(
    owner: string,
    id: string,
    request: { offset?: number; count?: number; maxBytes?: number } = {}
  ): Promise<TerminalPtyOutputFrame> {
    const scoped = requireOwner(owner);
    const sessionId = requireSessionId(id);
    const runtime = await this.runtime();
    const page = runtime.read(scoped, sessionId, request);
    const sequence = runtime.screen(scoped, sessionId).sequence;
    return {
      type: "output",
      sequence,
      sessionId,
      text: page.text,
      totalLines: page.totalLines,
      lineBegin: page.lineBegin,
      lineEnd: page.lineEnd,
      truncated: page.truncated,
    };
  }

  /**
   * Write input, optionally waiting for the backend readiness settlement.
   */
  async write(
    owner: string,
    id: string,
    request: { data: string; submit?: boolean; wait?: boolean; timeoutMs?: number }
  ): Promise<TerminalPtyAckFrame> {
    const scoped = requireOwner(owner);
    const sessionId = requireSessionId(id);
    if (typeof request?.data !== "string") {
      throw invalid("PTY input requires a string data field");
    }
    const runtime = await this.runtime();
    try {
      if (request.wait === true && runtime.send) {
        await runtime.send(scoped, sessionId, {
          text: request.data,
          submit: request.submit,
          ...(request.timeoutMs !== undefined
            ? { timeoutMs: request.timeoutMs }
            : {}),
        });
      } else {
        await runtime.write(
          scoped,
          sessionId,
          `${request.data}${request.submit === false ? "" : "\n"}`
        );
      }
      return { type: "ack", sessionId, accepted: true };
    } catch (error: unknown) {
      throw asTerminalError(error, "failed to write PTY input");
    }
  }

  /** Deliver a signal to the session foreground process group. */
  async signal(
    owner: string,
    id: string,
    signal: string
  ): Promise<TerminalPtyAckFrame> {
    const scoped = requireOwner(owner);
    const sessionId = requireSessionId(id);
    if (typeof signal !== "string" || signal.length === 0) {
      throw invalid("PTY signal must be a non-empty string");
    }
    const runtime = await this.runtime();
    const result = await runtime.signal(scoped, sessionId, signal);
    return {
      type: "ack",
      sessionId,
      accepted: result.delivered === true,
      signal,
      ...(result.targetPgid !== undefined
        ? { targetPgid: result.targetPgid }
        : {}),
    };
  }

  /** Resize a session's emulated screen and return its state frame. */
  async resize(
    owner: string,
    id: string,
    cols: number,
    rows: number
  ): Promise<TerminalPtyStateFrame> {
    const scoped = requireOwner(owner);
    const sessionId = requireSessionId(id);
    if (!Number.isInteger(cols) || cols < 2) {
      throw invalid("PTY cols must be an integer >= 2");
    }
    if (!Number.isInteger(rows) || rows < 1) {
      throw invalid("PTY rows must be an integer >= 1");
    }
    const runtime = await this.runtime();
    runtime.resize(scoped, sessionId, cols, rows);
    const snapshot = await this.reconnect(scoped, sessionId);
    return {
      type: "state",
      info: snapshot.info,
      writable: snapshot.writable,
    };
  }

  /** Close a session and return its terminal state frame. */
  async close(
    owner: string,
    id: string,
    reason?: string
  ): Promise<TerminalPtyStateFrame> {
    const scoped = requireOwner(owner);
    const sessionId = requireSessionId(id);
    const runtime = await this.runtime();
    const before = runtime.list(scoped).find((item) => item.sessionId === sessionId);
    try {
      await runtime.kill(scoped, sessionId, reason);
    } catch (error: unknown) {
      throw asTerminalError(error, "failed to close PTY session");
    }
    const info: TerminalPtyInfo = before
      ? {
          ...toInfo(before),
          status: {
            kind: "exited",
            state: "exited",
            exitCode:
              before.status.kind === "exited" ? before.status.exitCode ?? null : null,
            signal:
              before.status.kind === "exited" ? before.status.signal ?? null : null,
          },
        }
      : {
          sessionId,
          type: "shell",
          status: { kind: "exited", state: "exited", exitCode: null, signal: null },
        };
    return { type: "state", info, writable: false };
  }

  /** Whether an owner has a live session (used by lifecycle fences). */
  async hasOwnerActivity(owner: string): Promise<boolean> {
    const scoped = requireOwner(owner);
    const runtime = await this.runtime();
    if (runtime.hasOwnerActivity) return runtime.hasOwnerActivity(scoped);
    return (await runtime.list(scoped)).length > 0;
  }

  /** Dispose every session and release the runtime. */
  async dispose(): Promise<void> {
    if (!this.runtimePromise) return;
    const runtime = await this.runtimePromise.catch(() => undefined);
    await runtime?.dispose?.();
    this.runtimePromise = undefined;
  }

  private infoOf(
    runtime: TerminalPtyRuntime,
    owner: string,
    id: string,
    status: {
      kind: "running" | "exited";
      exitCode?: number | null;
      signal?: NodeJS.Signals | null;
    }
  ): TerminalPtyInfo {
    const known = runtime.list(owner).find((item) => item.sessionId === id);
    if (known) return toInfo({ ...known, status });
    return {
      sessionId: id,
      type: "shell",
      status: toStatus(status),
    };
  }
}
