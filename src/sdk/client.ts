import "reflect-metadata";
import { spawn, type ChildProcess } from "node:child_process";
import {
  JsonRpcLineTransport,
  JsonRpcResponseError,
  negotiateProtocolVersion,
  SDK_PROTOCOL_VERSION,
  SDK_RPC_ERRORS,
  SdkProtocolError,
  SdkVersionMismatchError,
  TransportClosedError,
  type InitializeParams,
  type InitializeResult,
  type PingResult,
  type SdkPromptContentBlock,
  type SessionPromptParams,
  type SessionPromptResult,
} from "./protocol";

export interface HarnessSdkNotification {
  method: string;
  params: Record<string, unknown>;
}

export type HarnessSdkNotificationFilter = (
  notification: HarnessSdkNotification
) => boolean;

export interface HarnessSdkClientOptions {
  command?: string;
  args?: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  protocolVersion?: string;
  initializeTimeoutMs?: number;
  requestTimeoutMs?: number;
  shutdownTimeoutMs?: number;
  disposeEofGraceMs?: number;
  disposeGraceMs?: number;
}

export interface HarnessSdkSubscription
  extends AsyncIterable<HarnessSdkNotification> {
  next(): Promise<HarnessSdkNotification>;
  tryNext(): HarnessSdkNotification | undefined;
  close(): void;
}

const DEFAULT_INITIALIZE_TIMEOUT_MS = 10_000;
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 1_000;
const DEFAULT_DISPOSE_EOF_GRACE_MS = 6_000;
const DEFAULT_DISPOSE_GRACE_MS = 3_000;
const STDERR_TAIL_LIMIT = 400;

interface SubscriptionState {
  readonly queue: HarnessSdkNotification[];
  readonly waiters: Array<{
    resolve: (item: HarnessSdkNotification) => void;
    reject: (error: Error) => void;
  }>;
  readonly filter: HarnessSdkNotificationFilter | undefined;
  failure: Error | undefined;
}

class HarnessSdkSubscriptionImpl implements HarnessSdkSubscription {
  constructor(
    private readonly state: SubscriptionState,
    private readonly unsubscribe: () => void
  ) {}

  next(): Promise<HarnessSdkNotification> {
    const queued = this.state.queue.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    if (this.state.failure !== undefined) return Promise.reject(this.state.failure);
    return new Promise((resolve, reject) => {
      this.state.waiters.push({ resolve, reject });
    });
  }

  tryNext(): HarnessSdkNotification | undefined {
    return this.state.queue.shift();
  }

  close(): void {
    this.unsubscribe();
    this.state.queue.length = 0;
    this.fail(new TransportClosedError("SDK notification subscription closed"));
  }

  fail(error: Error): void {
    this.state.failure ??= error;
    for (const waiter of this.state.waiters.splice(0)) {
      waiter.reject(this.state.failure);
    }
  }

  push(notification: HarnessSdkNotification): void {
    let matches: boolean;
    try {
      matches =
        this.state.filter === undefined || this.state.filter(notification);
    } catch (error) {
      this.unsubscribe();
      this.fail(
        error instanceof Error
          ? error
          : new SdkProtocolError(String(error), "SdkSubscriptionError")
      );
      return;
    }
    if (!matches) return;
    const waiter = this.state.waiters.shift();
    if (waiter !== undefined) waiter.resolve(notification);
    else this.state.queue.push(notification);
  }

  async *[Symbol.asyncIterator](): AsyncIterator<HarnessSdkNotification> {
    for (;;) yield await this.next();
  }
}

export class HarnessSdkClient {
  readonly options: HarnessSdkClientOptions;
  private child: ChildProcess | undefined;
  private transport: JsonRpcLineTransport | undefined;
  private readonly stderrTail: string[] = [];
  private readonly subscriptions = new Map<string, HarnessSdkSubscriptionImpl>();
  private subscriptionSerial = 0;
  private exitCode: number | null | undefined;
  private spawnError: Error | undefined;
  private closeTask: Promise<void> | undefined;

  constructor(options: HarnessSdkClientOptions = {}) {
    this.options = options;
  }

  start(): void {
    if (this.closeTask !== undefined) {
      throw new TransportClosedError("SDK client is closed");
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
      throw new TransportClosedError(
        "SDK runtime did not expose piped stdio"
      );
    }
    child.once("error", (error) => {
      this.spawnError = error;
      this.transport?.close();
      this.failSubscriptions(
        this.closedError("SDK runtime failed to start")
      );
    });
    stdin.on("error", () => undefined);
    stderr.setEncoding("utf8");
    let stderrBuffer = "";
    stderr.on("data", (chunk: string) => {
      stderrBuffer += chunk;
      const newline = stderrBuffer.lastIndexOf("\n");
      if (newline >= 0) {
        this.appendStderr(stderrBuffer.slice(0, newline).split("\n"));
        stderrBuffer = stderrBuffer.slice(newline + 1);
      }
    });
    stderr.once("close", () => {
      if (stderrBuffer.length > 0) this.appendStderr([stderrBuffer]);
    });
    child.once("exit", (code) => {
      this.exitCode = code;
      this.failSubscriptions(this.closedError("SDK runtime exited"));
    });
    child.once("close", () => {
      this.transport?.close();
    });
    const transport = new JsonRpcLineTransport(stdout, stdin);
    transport.onRequest(async (method) => {
      throw new SdkProtocolError(
        `SDK runtime sent an unsupported request "${method}"`
      );
    });
    transport.onNotification((method, params) => {
      this.dispatchNotification({ method, params });
    });
    transport.start();
    this.transport = transport;
  }

  async initialize(
    params: InitializeParams = {}
  ): Promise<InitializeResult> {
    this.start();
    const requested = params.protocolVersion ?? this.options.protocolVersion;
    let result: unknown;
    try {
      result = await this.request(
        "initialize",
        {
          ...params,
          protocolVersion: requested ?? SDK_PROTOCOL_VERSION,
        },
        this.initializeTimeout()
      );
    } catch (error) {
      if (
        error instanceof JsonRpcResponseError &&
        error.jsonRpcCode === SDK_RPC_ERRORS.versionMismatch
      ) {
        throw new SdkVersionMismatchError(error.message);
      }
      throw error;
    }
    if (
      !isRecord(result) ||
      !isRecord(result.serverInfo) ||
      typeof result.serverInfo.name !== "string" ||
      typeof result.serverInfo.version !== "string" ||
      typeof result.protocolVersion !== "string"
    ) {
      throw new SdkProtocolError(
        `initialize returned no server identity: ${JSON.stringify(result)}`
      );
    }
    negotiateProtocolVersion(
      result.protocolVersion,
      requested ?? SDK_PROTOCOL_VERSION
    );
    return {
      serverInfo: {
        name: result.serverInfo.name,
        version: result.serverInfo.version,
      },
      protocolVersion: result.protocolVersion,
    };
  }

  ping(timeoutMs?: number): Promise<PingResult> {
    return this.request("ping", {}, timeoutMs).then((result) => {
      if (!isRecord(result) || result.pong !== true) {
        throw new SdkProtocolError(
          `ping returned an unexpected result: ${JSON.stringify(result)}`
        );
      }
      return {
        pong: true,
        at: typeof result.at === "number" ? result.at : Date.now(),
      };
    });
  }

  prompt(
    sessionId: string,
    prompt: string | SdkPromptContentBlock[],
    options: { title?: string; timeZone?: string; timeoutMs?: number } = {}
  ): Promise<SessionPromptResult> {
    const params: SessionPromptParams = {
      sessionId,
      ...(typeof prompt === "string"
        ? { prompt }
        : { contentBlocks: prompt }),
      ...(options.title === undefined ? {} : { title: options.title }),
      ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
    };
    return this.request(
      "session/prompt",
      { ...params },
      options.timeoutMs
    ).then((result) => {
      if (
        !isRecord(result) ||
        typeof result.turnId !== "string" ||
        typeof result.finishReason !== "string" ||
        typeof result.text !== "string"
      ) {
        throw new SdkProtocolError(
          `session/prompt returned no turn result: ${JSON.stringify(result)}`
        );
      }
      return {
        sessionId:
          typeof result.sessionId === "string" ? result.sessionId : sessionId,
        turnId: result.turnId,
        finishReason: result.finishReason,
        text: result.text,
        steps: typeof result.steps === "number" ? result.steps : 0,
        events: typeof result.events === "number" ? result.events : 0,
      };
    });
  }

  async request(
    method: string,
    params?: object,
    timeoutMs?: number
  ): Promise<unknown> {
    this.start();
    if (this.exitCode !== undefined || this.spawnError !== undefined) {
      throw this.closedError("SDK runtime is not running");
    }
    const transport = this.transport;
    if (transport === undefined) {
      throw new TransportClosedError("SDK runtime is not running");
    }
    const timeout = timeoutMs ?? this.options.requestTimeoutMs;
    try {
      if (timeout === undefined) return await transport.request(method, params ?? {});
      const abandon = new AbortController();
      const timer = setTimeout(() => {
        abandon.abort(this.timeoutError(method, timeout));
      }, timeout);
      try {
        return await transport.request(method, params ?? {}, abandon.signal);
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      if (
        error instanceof JsonRpcResponseError ||
        error instanceof SdkVersionMismatchError ||
        error instanceof SdkProtocolError
      ) {
        throw error;
      }
      throw this.closedError(errorMessage(error));
    }
  }

  subscribe(
    filter?: HarnessSdkNotificationFilter
  ): HarnessSdkSubscription {
    const id = String(this.subscriptionSerial++);
    const state: SubscriptionState = {
      queue: [],
      waiters: [],
      filter,
      failure: undefined,
    };
    const subscription = new HarnessSdkSubscriptionImpl(state, () => {
      this.subscriptions.delete(id);
    });
    if (this.closeTask !== undefined || this.exitCode !== undefined || this.spawnError !== undefined) {
      subscription.fail(this.closedError("SDK runtime closed"));
      return subscription;
    }
    this.subscriptions.set(id, subscription);
    return subscription;
  }

  subscribeSession(
    sessionId: string
  ): HarnessSdkSubscription {
    return this.subscribe((notification) => {
      const value = notification.params.sessionId;
      return typeof value === "string" && value === sessionId;
    });
  }

  close(): Promise<void> {
    this.closeTask ??= this.performClose();
    return this.closeTask;
  }

  private async performClose(): Promise<void> {
    const child = this.child;
    if (child === undefined) return;
    try {
      await this.request(
        "shutdown",
        {},
        this.options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS
      );
    } catch {
      this.appendStderr(["shutdown request failed; disposing the process"]);
    }
    await this.disposeChild(child);
    this.transport?.close();
    this.failSubscriptions(this.closedError("SDK runtime closed"));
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

  private dispatchNotification(notification: HarnessSdkNotification): void {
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

  private initializeTimeout(): number {
    return this.options.initializeTimeoutMs ?? DEFAULT_INITIALIZE_TIMEOUT_MS;
  }

  private timeoutError(method: string, timeoutMs: number): Error {
    return new SdkProtocolError(
      `${method} timed out after ${timeoutMs}ms`,
      "SdkRequestTimeoutError",
      504
    );
  }

  private closedError(reason: string): TransportClosedError {
    const parts = [`SDK runtime: ${reason}`];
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
