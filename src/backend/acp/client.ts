import "reflect-metadata";
import { spawn, type ChildProcess } from "node:child_process";
import {
  JsonRpcLineTransport,
  TransportClosedError,
} from "../sdk/protocol";
import {
  ACP_PROTOCOL_VERSION,
  type AcpCancelParams,
  type AcpCloseSessionParams,
  type AcpInitializeParams,
  type AcpInitializeResult,
  type AcpNewSessionParams,
  type AcpNewSessionResult,
  type AcpPromptParams,
  type AcpPromptResult,
  type AcpSessionUpdateNotification,
} from "./protocol";

export interface HarnessAcpNotification {
  method: string;
  params: Record<string, unknown>;
}

export type HarnessAcpNotificationFilter = (
  notification: HarnessAcpNotification
) => boolean;

export interface HarnessAcpClientOptions {
  command?: string;
  args?: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  protocolVersion?: number;
  initializeTimeoutMs?: number;
  requestTimeoutMs?: number;
  shutdownTimeoutMs?: number;
  disposeEofGraceMs?: number;
  disposeGraceMs?: number;
}

export interface HarnessAcpSubscription {
  next(): Promise<HarnessAcpNotification>;
  tryNext(): HarnessAcpNotification | undefined;
  close(): void;
}

interface SubscriptionState {
  queue: HarnessAcpNotification[];
  waiters: Array<{
    resolve: (item: HarnessAcpNotification) => void;
    reject: (error: Error) => void;
  }>;
  filter: HarnessAcpNotificationFilter | undefined;
  failure: Error | undefined;
}

const DEFAULT_INITIALIZE_TIMEOUT_MS = 10_000;
const DEFAULT_DISPOSE_EOF_GRACE_MS = 6_000;
const DEFAULT_DISPOSE_GRACE_MS = 3_000;
const STDERR_TAIL_LIMIT = 200;

class AcpSubscriptionImpl implements HarnessAcpSubscription {
  constructor(
    private readonly state: SubscriptionState,
    private readonly unsubscribe: () => void
  ) {}

  next(): Promise<HarnessAcpNotification> {
    const queued = this.state.queue.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    if (this.state.failure !== undefined) {
      return Promise.reject(this.state.failure);
    }
    return new Promise((resolve, reject) => {
      this.state.waiters.push({ resolve, reject });
    });
  }

  tryNext(): HarnessAcpNotification | undefined {
    return this.state.queue.shift();
  }

  close(): void {
    this.unsubscribe();
    this.state.queue.length = 0;
    this.fail(new TransportClosedError("ACP notification subscription closed"));
  }

  fail(error: Error): void {
    this.state.failure ??= error;
    for (const waiter of this.state.waiters.splice(0)) {
      waiter.reject(this.state.failure);
    }
  }

  push(notification: HarnessAcpNotification): void {
    let matches: boolean;
    try {
      matches =
        this.state.filter === undefined || this.state.filter(notification);
    } catch (error) {
      this.unsubscribe();
      this.fail(error instanceof Error ? error : new TransportClosedError(String(error)));
      return;
    }
    if (!matches) return;
    const waiter = this.state.waiters.shift();
    if (waiter !== undefined) waiter.resolve(notification);
    else this.state.queue.push(notification);
  }
}

export class HarnessAcpClient {
  readonly options: HarnessAcpClientOptions;
  private child: ChildProcess | undefined;
  private transport: JsonRpcLineTransport | undefined;
  private readonly stderrTail: string[] = [];
  private readonly subscriptions = new Map<string, AcpSubscriptionImpl>();
  private subscriptionSerial = 0;
  private exitCode: number | null | undefined;
  private spawnError: Error | undefined;
  private closeTask: Promise<void> | undefined;

  constructor(options: HarnessAcpClientOptions = {}) {
    this.options = options;
  }

  start(): void {
    if (this.closeTask !== undefined) {
      throw new TransportClosedError("ACP client is closed");
    }
    if (this.child !== undefined) return;
    const child = spawn(
      this.options.command ?? process.execPath,
      this.options.args ?? [],
      {
        cwd: this.options.cwd,
        env: this.options.env ?? process.env,
        stdio: ["pipe", "pipe", "pipe"],
      }
    );
    this.child = child;
    const stdin = child.stdin;
    const stdout = child.stdout;
    const stderr = child.stderr;
    if (!stdin || !stdout || !stderr) {
      child.kill("SIGKILL");
      throw new TransportClosedError("ACP runtime did not expose piped stdio");
    }
    child.once("error", (error) => {
      this.spawnError = error;
      this.transport?.close();
      this.failSubscriptions(this.closedError("ACP runtime failed to start"));
    });
    stdin.on("error", () => undefined);
    stderr.setEncoding("utf8");
    stderr.on("data", (chunk: string) => {
      this.appendStderr(chunk.split("\n"));
    });
    child.once("exit", (code) => {
      this.exitCode = code;
      this.failSubscriptions(this.closedError("ACP runtime exited"));
    });
    child.once("close", () => {
      this.transport?.close();
    });
    const transport = new JsonRpcLineTransport(stdout, stdin);
    transport.onNotification((method, params) => {
      this.dispatchNotification({ method, params });
    });
    transport.start();
    this.transport = transport;
  }

  async initialize(
    params: AcpInitializeParams = {}
  ): Promise<AcpInitializeResult> {
    this.start();
    const protocolVersion =
      params.protocolVersion ??
      this.options.protocolVersion ??
      ACP_PROTOCOL_VERSION;
    const result = await this.request(
      "initialize",
      { ...params, protocolVersion },
      this.options.initializeTimeoutMs ?? DEFAULT_INITIALIZE_TIMEOUT_MS
    );
    if (!isRecord(result) || typeof result.protocolVersion !== "number") {
      throw new TransportClosedError(
        `initialize returned no protocol version: ${JSON.stringify(result)}`
      );
    }
    const caps = isRecord(result.agentCapabilities)
      ? result.agentCapabilities
      : {};
    const info = isRecord(result.agentInfo)
      ? result.agentInfo
      : { name: "", version: "" };
    return {
      protocolVersion: result.protocolVersion,
      agentInfo: {
        name: typeof info.name === "string" ? info.name : "",
        version: typeof info.version === "string" ? info.version : "",
      },
      agentCapabilities: caps,
      authMethods: Array.isArray(result.authMethods) ? result.authMethods : [],
    };
  }

  async newSession(
    params: AcpNewSessionParams,
    timeoutMs?: number
  ): Promise<AcpNewSessionResult> {
    const result = await this.request(
      "session/new",
      { ...params },
      timeoutMs ?? this.options.requestTimeoutMs
    );
    if (!isRecord(result) || typeof result.sessionId !== "string") {
      throw new TransportClosedError(
        `session/new returned no session id: ${JSON.stringify(result)}`
      );
    }
    return {
      sessionId: result.sessionId,
      configOptions: Array.isArray(result.configOptions)
        ? result.configOptions
        : undefined,
    };
  }

  async prompt(
    params: AcpPromptParams,
    timeoutMs?: number
  ): Promise<AcpPromptResult> {
    const result = await this.request(
      "session/prompt",
      { ...params },
      timeoutMs ?? this.options.requestTimeoutMs
    );
    if (!isRecord(result) || typeof result.stopReason !== "string") {
      throw new TransportClosedError(
        `session/prompt returned no stop reason: ${JSON.stringify(result)}`
      );
    }
    return { stopReason: result.stopReason as AcpPromptResult["stopReason"] };
  }

  cancel(params: AcpCancelParams): void {
    this.start();
    this.transport?.notify("session/cancel", { ...params });
  }

  closeSession(
    params: AcpCloseSessionParams,
    timeoutMs?: number
  ): Promise<unknown> {
    return this.request(
      "session/close",
      { ...params },
      timeoutMs ?? this.options.requestTimeoutMs
    );
  }

  subscribe(
    filter?: HarnessAcpNotificationFilter
  ): HarnessAcpSubscription {
    const id = String(this.subscriptionSerial++);
    const state: SubscriptionState = {
      queue: [],
      waiters: [],
      filter,
      failure: undefined,
    };
    const subscription = new AcpSubscriptionImpl(state, () => {
      this.subscriptions.delete(id);
    });
    if (
      this.closeTask !== undefined ||
      this.exitCode !== undefined ||
      this.spawnError !== undefined
    ) {
      subscription.fail(this.closedError("ACP runtime closed"));
      return subscription;
    }
    this.subscriptions.set(id, subscription);
    return subscription;
  }

  subscribeSession(sessionId: string): HarnessAcpSubscription {
    return this.subscribe((notification) => {
      const value = notification.params.sessionId;
      return typeof value === "string" && value === sessionId;
    });
  }

  async request(
    method: string,
    params?: object,
    timeoutMs?: number
  ): Promise<unknown> {
    this.start();
    if (this.exitCode !== undefined || this.spawnError !== undefined) {
      throw this.closedError("ACP runtime is not running");
    }
    const transport = this.transport;
    if (transport === undefined) {
      throw new TransportClosedError("ACP runtime is not running");
    }
    const timeout = timeoutMs ?? this.options.requestTimeoutMs;
    try {
      if (timeout === undefined) {
        return await transport.request(method, params ?? {});
      }
      const abandon = new AbortController();
      const timer = setTimeout(() => {
        abandon.abort(
          new TransportClosedError(
            `${method} timed out after ${timeout}ms`
          )
        );
      }, timeout);
      try {
        return await transport.request(method, params ?? {}, abandon.signal);
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      if (error instanceof TransportClosedError) throw error;
      throw this.closedError(errorMessage(error));
    }
  }

  close(): Promise<void> {
    this.closeTask ??= this.performClose();
    return this.closeTask;
  }

  private async performClose(): Promise<void> {
    const child = this.child;
    if (child === undefined) return;
    await this.disposeChild(child);
    this.transport?.close();
    this.failSubscriptions(this.closedError("ACP runtime closed"));
  }

  private async disposeChild(child: ChildProcess): Promise<void> {
    const eofGrace =
      this.options.disposeEofGraceMs ?? DEFAULT_DISPOSE_EOF_GRACE_MS;
    const grace = this.options.disposeGraceMs ?? DEFAULT_DISPOSE_GRACE_MS;
    try {
      child.stdin?.end();
    } catch {
      // stdin may already be closed
    }
    if (await this.waitForExit(child, eofGrace)) return;
    try {
      child.kill("SIGTERM");
    } catch {
      // the child may already be gone
    }
    if (await this.waitForExit(child, grace)) return;
    try {
      child.kill("SIGKILL");
    } catch {
      // the child may already be gone
    }
    await this.waitForExit(child, grace);
  }

  private waitForExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
    if (this.exitCode !== undefined) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (exited: boolean): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        child.off("exit", onExit);
        resolve(exited);
      };
      const onExit = (): void => finish(true);
      const timer = setTimeout(() => finish(false), timeoutMs);
      timer.unref?.();
      child.once("exit", onExit);
    });
  }

  private dispatchNotification(notification: HarnessAcpNotification): void {
    for (const subscription of this.subscriptions.values()) {
      subscription.push(notification);
    }
  }

  private failSubscriptions(error: Error): void {
    for (const subscription of this.subscriptions.values()) {
      subscription.fail(error);
    }
  }

  private appendStderr(lines: string[]): void {
    const kept = lines.filter((line) => line.length > 0);
    this.stderrTail.push(...kept);
    if (this.stderrTail.length > STDERR_TAIL_LIMIT) {
      this.stderrTail.splice(0, this.stderrTail.length - STDERR_TAIL_LIMIT);
    }
  }

  private closedError(reason: string): TransportClosedError {
    const parts = [`ACP runtime: ${reason}`];
    if (this.spawnError !== undefined) {
      parts.push(`spawn error: ${this.spawnError.message}`);
    }
    if (this.exitCode !== undefined) {
      parts.push(`exit code: ${String(this.exitCode)}`);
    }
    if (this.stderrTail.length > 0) {
      parts.push(`stderr tail:\n${this.stderrTail.join("\n")}`);
    }
    return new TransportClosedError(parts.join("\n"));
  }
}

export function isAcpSessionUpdateNotification(
  notification: HarnessAcpNotification
): notification is HarnessAcpNotification & {
  params: AcpSessionUpdateNotification;
} {
  return (
    notification.method === "session/update" &&
    !!notification.params &&
    typeof notification.params.sessionId === "string"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
