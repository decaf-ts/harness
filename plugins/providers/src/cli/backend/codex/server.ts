import type { ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import { ProvidersError } from "../../../shared/errors";
import type { CliConfig } from "../CliDriver";
import { hidden } from "../hidden";
import { codexEnvironment } from "./environment";

/** Longest wait for the answer to one question that is not a message. */
export const CODEX_ASK_TIMEOUT_MS = 30_000;

/** What `initialize` says about this client. */
const CLIENT_INFO = { name: "harness", title: null, version: "0.1.0" };

/** Fields of the answer in progress. */
interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
}

/** The answer this driver gives to a request of the program. */
export type CodexServerAnswer =
  | { result: unknown }
  | { error: { code: number; message: string } };

/** What a server of the program does besides answering the driver. */
export interface CodexServerHandlers {
  /** A notification of the program, by its method. */
  notification?(method: string, params: Record<string, unknown>): void;
  /** A request of the program; `undefined` answers `-32601`. */
  request?(
    method: string,
    params: Record<string, unknown>
  ): CodexServerAnswer | Promise<CodexServerAnswer> | undefined;
  /** The process ended; every pending request failed with the same error. */
  close?(error: CodexRequestError): void;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * @description A question of the driver that `codex app-server` failed or did not answer
 * @summary The message is the reason of the program, with the secrets of the run masked; `rpcCode`
 * is the code of a JSON-RPC error answer, absent for any other failure.
 * @class CodexRequestError
 * @extends ProvidersError
 * @category Providers
 */
export class CodexRequestError extends ProvidersError {
  /**
   * @param {string} message - why it failed.
   * @param {number} [rpcCode] - code of the JSON-RPC error of the program.
   */
  constructor(
    message: string,
    readonly rpcCode?: number
  ) {
    super(message, "CliProcessError", 503);
  }
}

/**
 * @description One `codex app-server` process talking JSON lines over stdio
 * @summary Sends a JSON-RPC request and waits for its answer. A server request it does not know is
 * answered `-32601`, so the program is never left waiting; a notification is ignored. Every pending
 * request fails when the process ends.
 * @class CodexServer
 * @category Providers
 */
export class CodexServer {
  private nextId = 0;
  private buffer = "";
  private readonly pending = new Map<number, Pending>();
  private ended?: CodexRequestError;

  /**
   * @param {ChildProcess} child - the process started through `CliProcesses`.
   * @param {CodexServerHandlers} [handlers] - what to do with notifications, requests and the end.
   */
  constructor(
    private readonly child: ChildProcess,
    private readonly handlers: CodexServerHandlers = {}
  ) {
    child.stdin?.on("error", () => undefined);
    child.stderr?.resume();
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => this.onData(chunk));
    child.once("exit", () => this.onEnded("codex app-server exited before answering"));
    child.once("error", (error: Error) =>
      this.onEnded(`codex app-server failed: ${error.message}`)
    );
  }

  /**
   * @description Send a request and wait for the answer of the program
   * @param {string} method - name of the request.
   * @param {Record<string, unknown>} params - its parameters.
   * @return {Promise<unknown>} the result of the answer.
   * @throws {CodexRequestError} when the program answers an error or ends first.
   */
  request(method: string, params: Record<string, unknown>): Promise<unknown> {
    if (this.ended) return Promise.reject(this.ended);
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.write({ jsonrpc: "2.0", id, method, params });
    });
  }

  /**
   * @description Tell the program something, expecting no answer
   * @param {string} method - name of the notification.
   * @param {Record<string, unknown>} params - its parameters.
   * @return {void}
   */
  notify(method: string, params: Record<string, unknown>): void {
    this.write({ jsonrpc: "2.0", method, params });
  }

  private write(frame: Record<string, unknown>): void {
    try {
      this.child.stdin?.write(`${JSON.stringify(frame)}\n`);
    } catch {
      // The end of the process reports itself.
    }
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    let newline: number;
    while ((newline = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (line) this.onFrame(line);
    }
  }

  private onFrame(line: string): void {
    let frame: Record<string, unknown>;
    try {
      const value: unknown = JSON.parse(line);
      if (!value || typeof value !== "object" || Array.isArray(value)) return;
      frame = value as Record<string, unknown>;
    } catch {
      return;
    }
    const { id, method } = frame;
    if (typeof id === "number" && (frame.result !== undefined || frame.error !== undefined)) {
      const pending = this.pending.get(id);
      if (!pending) return;
      this.pending.delete(id);
      if (frame.error === undefined) pending.resolve(frame.result);
      else pending.reject(this.rpcError(frame.error));
      return;
    }
    if (id !== undefined && id !== null && typeof method === "string") {
      this.onRequest(id, method, object(frame.params));
      return;
    }
    if (typeof method === "string") this.handlers.notification?.(method, object(frame.params));
  }

  /** Answers a request of the program; one this driver does not know is told `-32601`. */
  private onRequest(id: unknown, method: string, params: Record<string, unknown>): void {
    const reply = (answer: CodexServerAnswer | undefined): void => {
      if (answer && "result" in answer) {
        this.write({ jsonrpc: "2.0", id, result: answer.result });
      } else if (answer && "error" in answer) {
        this.write({ jsonrpc: "2.0", id, error: answer.error });
      } else {
        this.write({
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Unsupported server request: ${method.slice(0, 200)}` },
        });
      }
    };
    let answer: CodexServerAnswer | Promise<CodexServerAnswer> | undefined;
    try {
      answer = this.handlers.request?.(method, params);
    } catch {
      reply({ error: { code: -32603, message: "The request could not be answered" } });
      return;
    }
    if (answer instanceof Promise) {
      answer.then(reply, () =>
        reply({ error: { code: -32603, message: "The request could not be answered" } })
      );
    } else reply(answer);
  }

  private rpcError(error: unknown): CodexRequestError {
    const bag =
      error && typeof error === "object" && !Array.isArray(error)
        ? (error as Record<string, unknown>)
        : {};
    const message =
      typeof bag.message === "string" && bag.message.trim()
        ? bag.message.slice(0, 2_000)
        : "codex app-server request failed";
    return new CodexRequestError(message, typeof bag.code === "number" ? bag.code : undefined);
  }

  private onEnded(reason: string): void {
    if (this.ended) return;
    this.ended = new CodexRequestError(reason);
    for (const [id, pending] of this.pending) {
      this.pending.delete(id);
      pending.reject(this.ended);
    }
    this.handlers.close?.(this.ended);
  }
}

/**
 * @description Say hello to a server of the program
 * @summary Sends `initialize` with the experimental API and then the `initialized` notification.
 * @param {CodexServer} server - the server of the process.
 * @return {Promise<void>} resolves when the program answered.
 * @throws {CodexRequestError} when it refuses or ends first.
 * @function handshake
 * @category Providers
 */
export async function handshake(server: CodexServer): Promise<void> {
  await server.request("initialize", {
    clientInfo: CLIENT_INFO,
    capabilities: { experimentalApi: true },
  });
  server.notify("initialized", {});
}

/**
 * @description Start a `codex app-server`, handshake it and ask it one thing
 * @summary Runs in a temporary folder with the environment of the CLI and the handshake
 * (`initialize`, then `initialized`), and ends the process before this settles, also when the
 * question fails or passes {@link CODEX_ASK_TIMEOUT_MS}.
 * @template T What the question gives.
 * @param {CliConfig} config - how to run the program.
 * @param {string} reason - why it starts, for the log.
 * @param {Function} work - asks through the server.
 * @param {Object} [options] - the arguments, the folder and the time limit.
 * @return {Promise<T>} the answer.
 * @throws {CodexRequestError} (503) when the program fails, answers an error or does not answer in
 * time; the secrets of the run are masked.
 * @function askCodex
 * @category Providers
 */
export async function askCodex<T>(
  config: CliConfig,
  reason: string,
  work: (server: CodexServer) => Promise<T>,
  options: { args?: string[]; cwd?: string; timeoutMs?: number } = {}
): Promise<T> {
  const { args = ["app-server"], cwd = tmpdir(), timeoutMs = CODEX_ASK_TIMEOUT_MS } = options;
  const child = config.processes.start({
    cli: "codex",
    command: config.command,
    args,
    env: codexEnvironment(config),
    cwd,
    reason,
  });
  const server = new CodexServer(child);
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new CodexRequestError("Codex did not answer in time")),
      timeoutMs
    );
  });
  let ended = "the question was answered";
  try {
    await Promise.race([handshake(server), late]);
    return await Promise.race([work(server), late]);
  } catch (error: unknown) {
    ended = "the question failed";
    if (error instanceof CodexRequestError) {
      throw new CodexRequestError(hidden(error.message, config).slice(0, 2_000), error.rpcCode);
    }
    if (error instanceof ProvidersError) throw error;
    const why = error instanceof Error ? error.message : String(error);
    throw new CodexRequestError(`Codex did not answer: ${hidden(why, config).slice(0, 200)}`);
  } finally {
    clearTimeout(timer);
    await config.processes.end(child, ended);
  }
}
