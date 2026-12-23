import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { Readable, Writable } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { HarnessError } from "../../shared/errors";

/**
 * Supported harness SDK protocol version.
 */
export const SDK_PROTOCOL_VERSION = "1.0.0";
/**
 * Server name advertised by the SDK runtime.
 */
export const SDK_SERVER_NAME = "decaf-harness-sdk-runtime";

/**
 * JSON-RPC error codes used by the SDK runtime.
 */
export const SDK_RPC_ERRORS = {
  parseError: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  internalError: -32603,
  versionMismatch: -32010,
} as const;

/**
 * JSON-RPC request/response identifier.
 */
export type JsonRpcId = string | number;

/**
 * Server identity returned by `initialize`.
 */
export interface SdkServerInfo {
  name: string;
  version: string;
}

/**
 * Parameters for the SDK `initialize` request.
 */
export interface InitializeParams {
  protocolVersion?: string;
  cwd?: string;
  provider?: string;
  model?: string;
  /**
   * Agent preset id to select for the runtime; must name one of the registered
   * SDK presets (the Web-equivalent roster), otherwise the standard default is
   * used.
   */
  preset?: string;
  clientInfo?: { name?: string; version?: string };
}

/**
 * Result of the SDK `initialize` request.
 */
export interface InitializeResult {
  serverInfo: SdkServerInfo;
  protocolVersion: string;
  /** The preset id actually selected for the runtime; absent when presets are unavailable. */
  preset?: string;
}

/**
 * One content block in an SDK prompt.
 */
export interface SdkPromptContentBlock {
  type: string;
  text?: string;
  [key: string]: unknown;
}

/**
 * Parameters for the `session/prompt` request.
 */
export interface SessionPromptParams {
  sessionId: string;
  prompt?: string;
  contentBlocks?: SdkPromptContentBlock[];
  timeZone?: string;
  title?: string;
}

/**
 * Result of the `session/prompt` request.
 */
export interface SessionPromptResult {
  sessionId: string;
  turnId: string;
  finishReason: string;
  text: string;
  steps: number;
  events: number;
  /** Preset id the session composed for this turn; absent when presets are unavailable. */
  preset?: string;
}

/**
 * One session event delivered to an SDK client.
 */
export interface SdkSessionEvent {
  id: string;
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, unknown>;
  ts: number;
}

/**
 * Notification carrying one session event.
 */
export interface SessionEventNotification {
  sessionId: string;
  event: SdkSessionEvent;
}

/**
 * Result of the `ping` request.
 */
export interface PingResult {
  pong: true;
  at: number;
}

/**
 * Request methods and their parameter/result shapes.
 */
export interface SdkRequestMap {
  initialize: { params: InitializeParams; result: InitializeResult };
  ping: { params: undefined; result: PingResult };
  "session/prompt": { params: SessionPromptParams; result: SessionPromptResult };
  shutdown: { params: undefined; result: Record<string, never> };
}

/**
 * Notification methods and their payload shapes.
 */
export interface SdkNotificationMap {
  "session.event": SessionEventNotification;
}

/**
 * Base error for SDK protocol failures.
 */
export class SdkProtocolError extends HarnessError {
  constructor(
    msg: string | Error | unknown,
    name: string = "SdkProtocolError",
    code: number = 500
  ) {
    super(msg, name, code);
  }
}

/**
 * Error raised when the SDK protocol version is incompatible.
 */
export class SdkVersionMismatchError extends SdkProtocolError {
  readonly jsonRpcCode: number = SDK_RPC_ERRORS.versionMismatch;

  constructor(message: string) {
    super(message, "SdkVersionMismatchError", 409);
  }
}

/**
 * JSON-RPC error carrying a protocol error code.
 */
export class JsonRpcError extends SdkProtocolError {
  readonly jsonRpcCode: number;
  readonly data?: unknown;

  constructor(
    message: string,
    jsonRpcCode: number = SDK_RPC_ERRORS.internalError,
    data?: unknown
  ) {
    super(message, "JsonRpcError", 500);
    this.jsonRpcCode = jsonRpcCode;
    this.data = data;
  }
}

/**
 * JSON-RPC error received in a response frame.
 */
export class JsonRpcResponseError extends SdkProtocolError {
  readonly jsonRpcCode: number | undefined;
  readonly data?: unknown;

  constructor(code: number | undefined, message: string, data?: unknown) {
    super(message, "JsonRpcResponseError", 500);
    this.jsonRpcCode = code;
    this.data = data;
  }
}

/**
 * Error raised when the JSON-RPC transport is closed.
 */
export class TransportClosedError extends SdkProtocolError {
  constructor(message: string) {
    super(message, "TransportClosedError", 503);
  }
}

function protocolMajor(version: string): number | undefined {
  const trimmed = version.trim();
  const match = /^(\d+)(?:\.|$)/.exec(trimmed);
  if (!match) return undefined;
  const major = Number(match[1]);
  return Number.isSafeInteger(major) && major >= 0 ? major : undefined;
}

/**
 * Negotiate the SDK protocol version for a client request.
 */
export function negotiateProtocolVersion(
  requested: string | undefined,
  supported: string = SDK_PROTOCOL_VERSION
): string {
  if (requested === undefined || requested.trim().length === 0) {
    return supported;
  }
  const requestedMajor = protocolMajor(requested);
  const supportedMajor = protocolMajor(supported);
  if (requestedMajor === undefined) {
    throw new SdkVersionMismatchError(
      `Invalid SDK protocol version "${requested}"; expected a semver-like value`
    );
  }
  if (supportedMajor === undefined) {
    throw new SdkVersionMismatchError(
      `Invalid supported SDK protocol version "${supported}"`
    );
  }
  if (requestedMajor !== supportedMajor) {
    throw new SdkVersionMismatchError(
      `SDK protocol version mismatch: client requested "${requested}" but this runtime supports "${supported}"`
    );
  }
  return requested;
}

/**
 * Whether a requested SDK protocol version is compatible.
 */
export function isProtocolVersionCompatible(
  requested: string | undefined,
  supported: string = SDK_PROTOCOL_VERSION
): boolean {
  try {
    negotiateProtocolVersion(requested, supported);
    return true;
  } catch {
    return false;
  }
}

type RequestHandler = (
  method: string,
  params: Record<string, unknown>
) => Promise<unknown>;
type NotificationHandler = (
  method: string,
  params: Record<string, unknown>
) => void;

/**
 * Transport peer that can send requests and notifications.
 */
export interface JsonRpcTransportPeer {
  request(method: string, params: object, signal?: AbortSignal): Promise<unknown>;
  notify(method: string, params?: object): void;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/**
 * Newline-delimited JSON-RPC transport over a readable/writable pair.
 */
export class JsonRpcLineTransport implements JsonRpcTransportPeer {
  private buffer = "";
  private failure: Error | undefined;
  private readonly decoder = new StringDecoder("utf8");
  private started = false;
  private requestHandler: RequestHandler | undefined;
  private notificationHandler: NotificationHandler | undefined;
  private readonly pending = new Map<JsonRpcId, PendingRequest>();

  constructor(
    private readonly input: Readable,
    private readonly output: Writable
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    this.input.on("data", this.onData);
    this.input.on("error", this.onInputError);
    this.input.on("end", this.onInputEnd);
  }

  close(): void {
    this.input.off("data", this.onData);
    this.input.off("error", this.onInputError);
    this.input.off("end", this.onInputEnd);
    this.failPending(new TransportClosedError("JSON-RPC transport closed"));
  }

  onRequest(handler: RequestHandler): void {
    this.requestHandler = handler;
  }

  onNotification(handler: NotificationHandler): void {
    this.notificationHandler = handler;
  }

  request(method: string, params: object, signal?: AbortSignal): Promise<unknown> {
    if (this.failure !== undefined) return Promise.reject(this.failure);
    const id = `req_${randomUUID().replaceAll("-", "")}`;
    const message = { jsonrpc: "2.0", id, method, params };
    return new Promise((resolve, reject) => {
      let detach = (): void => {};
      if (signal !== undefined) {
        if (signal.aborted) {
          reject(abortError(signal.reason));
          return;
        }
        const onAbort = (): void => {
          this.pending.delete(id);
          reject(abortError(signal.reason));
        };
        signal.addEventListener("abort", onAbort, { once: true });
        detach = () => {
          signal.removeEventListener("abort", onAbort);
        };
      }
      this.pending.set(id, {
        resolve: (value) => {
          detach();
          resolve(value);
        },
        reject: (error) => {
          detach();
          reject(error);
        },
      });
      try {
        this.write(message);
      } catch (error) {
        this.pending.delete(id);
        detach();
        reject(
          error instanceof Error
            ? error
            : new TransportClosedError(String(error))
        );
      }
    });
  }

  notify(method: string, params?: object): void {
    this.write(
      params === undefined
        ? { jsonrpc: "2.0", method }
        : { jsonrpc: "2.0", method, params }
    );
  }

  flush(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.output.write("", (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  private readonly onData = (chunk: Buffer | string): void => {
    this.buffer += typeof chunk === "string" ? chunk : this.decoder.write(chunk);
    this.drainLines();
  };

  private drainLines(): void {
    for (;;) {
      const newline = this.buffer.indexOf("\n");
      if (newline < 0) break;
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (!line) continue;
      void this.handleLine(line);
    }
  }

  private readonly onInputError = (error: Error): void => {
    this.failPending(error);
  };

  private readonly onInputEnd = (): void => {
    this.buffer += this.decoder.end();
    this.drainLines();
    this.failPending(new TransportClosedError("JSON-RPC input closed"));
  };

  private async handleLine(line: string): Promise<void> {
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (!message || typeof message !== "object") return;
    const frame = message as Record<string, unknown>;
    const id = frame.id;
    const method = frame.method;
    if (
      (typeof id === "string" || typeof id === "number") &&
      typeof method === "string"
    ) {
      await this.handleIncomingRequest(id, method, objectParams(frame.params));
      return;
    }
    if (typeof id === "string" || typeof id === "number") {
      this.handleIncomingResponse(id, frame);
      return;
    }
    if (typeof method === "string") {
      this.notificationHandler?.(method, objectParams(frame.params));
    }
  }

  private async handleIncomingRequest(
    id: JsonRpcId,
    method: string,
    params: Record<string, unknown>
  ): Promise<void> {
    const handler = this.requestHandler;
    if (!handler) {
      this.writeError(id, SDK_RPC_ERRORS.methodNotFound, `method not found: ${method}`);
      return;
    }
    try {
      const result = await handler(method, params);
      this.write({ jsonrpc: "2.0", id, result });
    } catch (error) {
      const code = jsonRpcCodeOf(error);
      const message = error instanceof Error ? error.message : String(error);
      this.writeError(id, code, message);
    }
  }

  private handleIncomingResponse(
    id: JsonRpcId,
    frame: Record<string, unknown>
  ): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    if (frame.error && typeof frame.error === "object") {
      const error = frame.error as Record<string, unknown>;
      pending.reject(
        new JsonRpcResponseError(
          typeof error.code === "number" ? error.code : undefined,
          typeof error.message === "string" ? error.message : "JSON-RPC error",
          error.data
        )
      );
      return;
    }
    pending.resolve(frame.result);
  }

  private writeError(id: JsonRpcId, code: number, message: string): void {
    this.write({ jsonrpc: "2.0", id, error: { code, message } });
  }

  private write(message: Record<string, unknown>): void {
    this.output.write(`${JSON.stringify(message)}\n`);
  }

  private failPending(error: Error): void {
    this.failure ??= error;
    const pending = [...this.pending.values()];
    this.pending.clear();
    for (const waiter of pending) waiter.reject(error);
  }
}

function jsonRpcCodeOf(error: unknown): number {
  if (
    error instanceof JsonRpcError ||
    error instanceof SdkVersionMismatchError
  ) {
    return error.jsonRpcCode;
  }
  return SDK_RPC_ERRORS.internalError;
}

function objectParams(params: unknown): Record<string, unknown> {
  return params && typeof params === "object" && !Array.isArray(params)
    ? (params as Record<string, unknown>)
    : {};
}

function abortError(reason: unknown): Error {
  return reason instanceof Error
    ? reason
    : new TransportClosedError(`JSON-RPC request aborted: ${String(reason)}`);
}
