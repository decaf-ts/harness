import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { isAbsolute } from "node:path";
import type { Readable, Writable } from "node:stream";
import { format } from "node:util";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import { asHarnessError, HarnessError } from "../../shared/errors";
import {
  bootHarnessSdkRuntime,
  endCommandsOnSignal,
  withHarnessContext,
  type HarnessSdkRuntime,
  type HarnessSdkRuntimeOptions,
  type LlmStreamChunk,
} from "../sdk/server";
import { JsonRpcError, JsonRpcLineTransport } from "../sdk/protocol";
import {
  ACP_PROTOCOL_VERSION,
  ACP_RPC_ERRORS,
  ACP_SERVER_NAME,
  ACP_SERVER_VERSION,
  AcpInvalidParamsError,
  AcpInvalidRequestError,
  AcpProtocolError,
  negotiateAcpProtocolVersion,
  parseToolArguments,
  promptText,
  toAcpStopReason,
  type AcpAgentInfo,
  type AcpInitializeResult,
  type AcpNewSessionResult,
  type AcpPromptParams,
  type AcpPromptResult,
  type AcpSessionUpdate,
} from "./protocol";

export const ACP_PROFILE = "acp";

export interface AcpJsonRpcServerOptions {
  serverInfo?: Partial<AcpAgentInfo>;
  protocolVersion?: number;
  maxSteps?: number;
  provider?: string;
  model?: string;
}

interface AcpSessionRecord {
  readonly sessionId: string;
  readonly cwd: string;
}

interface AcpInflightPrompt {
  readonly controller: AbortController;
}

function stringParam(
  params: Record<string, unknown>,
  key: string
): string | undefined {
  const value = params[key];
  return typeof value === "string" && value.trim().length > 0
    ? value
    : undefined;
}

function numberParam(
  params: Record<string, unknown>,
  key: string
): number | undefined {
  const value = params[key];
  return typeof value === "number" ? value : undefined;
}

function contentBlocks(
  params: Record<string, unknown>
): AcpPromptParams["prompt"] {
  const value = params.prompt;
  return Array.isArray(value) ? (value as AcpPromptParams["prompt"]) : [];
}

export class AcpJsonRpcServer extends Service {
  private readonly transport: JsonRpcLineTransport;
  private readonly runtime: HarnessSdkRuntime;
  private readonly options: AcpJsonRpcServerOptions;
  private readonly serverInfo: AcpAgentInfo;
  private readonly protocolVersion: number;
  private readonly sessions = new Map<string, AcpSessionRecord>();
  private readonly prompts = new Map<string, AcpInflightPrompt>();
  private initialized = false;
  private shuttingDown = false;

  constructor(
    transport: JsonRpcLineTransport,
    runtime: HarnessSdkRuntime,
    options: AcpJsonRpcServerOptions = {}
  ) {
    super();
    this.transport = transport;
    this.runtime = runtime;
    this.options = options;
    this.serverInfo = {
      name: options.serverInfo?.name ?? ACP_SERVER_NAME,
      version: options.serverInfo?.version ?? ACP_SERVER_VERSION,
    };
    this.protocolVersion = options.protocolVersion ?? ACP_PROTOCOL_VERSION;
  }

  get isInitialized(): boolean {
    return this.initialized;
  }

  get isShuttingDown(): boolean {
    return this.shuttingDown;
  }

  async handleRequest(
    method: string,
    params: Record<string, unknown> = {},
    ...args: MaybeContextualArg<any>
  ): Promise<unknown> {
    const { log } = this.logCtx(withHarnessContext(args), this.handleRequest);
    log.debug(`Handling ACP JSON-RPC request "${method}"`);
    switch (method) {
      case "initialize":
        return this.initialize(params);
      case "authenticate":
        this.assertNotShuttingDown();
        return {};
      case "session/new":
        return this.newSession(params, ...args);
      case "session/prompt":
        return this.prompt(params, ...args);
      case "session/close":
        return this.closeSession(params);
      case "session/cancel":
        await this.cancel(params);
        return {};
      case "ping":
        return { pong: true, at: Date.now() };
      case "shutdown":
        this.shuttingDown = true;
        return {};
      default:
        throw new JsonRpcError(
          `Unknown ACP JSON-RPC method "${method}"`,
          ACP_RPC_ERRORS.methodNotFound
        );
    }
  }

  handleNotification(
    method: string,
    params: Record<string, unknown> = {}
  ): void {
    if (method === "session/cancel") {
      void this.cancel(params);
    }
  }

  async close(): Promise<void> {
    this.shuttingDown = true;
    for (const prompt of this.prompts.values()) {
      prompt.controller.abort(
        new AcpProtocolError("ACP server is shutting down")
      );
    }
    this.prompts.clear();
    this.sessions.clear();
  }

  private async initialize(
    params: Record<string, unknown>
  ): Promise<AcpInitializeResult> {
    this.assertNotShuttingDown();
    const requested = numberParam(params, "protocolVersion");
    const protocolVersion = negotiateAcpProtocolVersion(
      requested === undefined ? undefined : requested
    );
    const provider = stringParam(params, "provider") ?? this.options.provider;
    const model = stringParam(params, "model") ?? this.options.model;
    if (provider || model) {
      await this.runtime.selectModel?.(provider, model);
    }
    this.initialized = true;
    return {
      protocolVersion,
      agentInfo: { ...this.serverInfo },
      agentCapabilities: {
        mcpCapabilities: { http: false, sse: false, stdio: false },
        promptCapabilities: {
          image: false,
          audio: false,
          embeddedContext: false,
        },
        sessionCapabilities: { close: {} },
      },
      authMethods: [],
    };
  }

  private async newSession(
    params: Record<string, unknown>,
    ...args: MaybeContextualArg<any>
  ): Promise<AcpNewSessionResult> {
    this.assertInitialized();
    const requestedCwd = stringParam(params, "cwd");
    const cwd = requestedCwd ?? process.cwd();
    if (!isAbsolute(cwd)) {
      throw new AcpInvalidParamsError(
        `cwd must be an absolute path: ${cwd}`
      );
    }
    const mcpServers = params.mcpServers;
    if (Array.isArray(mcpServers) && mcpServers.length > 0) {
      throw new AcpInvalidParamsError(
        "mcpServers are not supported by the ACP profile"
      );
    }
    const sessionId = randomUUID();
    await this.runtime.sessions.createSession(
      { sessionId, title: `ACP session ${cwd}` },
      ...args
    );
    this.sessions.set(sessionId, { sessionId, cwd });
    return { sessionId, configOptions: [] };
  }

  private async prompt(
    params: Record<string, unknown>,
    ...args: MaybeContextualArg<any>
  ): Promise<AcpPromptResult> {
    this.assertInitialized();
    const sessionId = stringParam(params, "sessionId");
    if (!sessionId) {
      throw new AcpInvalidParamsError(
        "session/prompt requires a non-empty sessionId"
      );
    }
    await this.ensureSession(sessionId, ...args);
    if (this.prompts.has(sessionId)) {
      throw new AcpInvalidParamsError(
        `a prompt is already in flight for session "${sessionId}"`
      );
    }
    const text = promptText(contentBlocks(params));
    if (!text.trim()) {
      throw new AcpInvalidParamsError(
        "session/prompt requires prompt text"
      );
    }
    const inflight: AcpInflightPrompt = { controller: new AbortController() };
    this.prompts.set(sessionId, inflight);
    const messageId = `msg_${randomUUID().replaceAll("-", "")}`;
    try {
      const result = await this.runtime.agents.runTurn(
        sessionId,
        text,
        {
          model: this.options.model,
          maxSteps: this.options.maxSteps,
          signal: inflight.controller.signal,
          onChunk: (chunk) => this.forwardChunk(sessionId, messageId, chunk),
        },
        ...args
      );
      return {
        stopReason: toAcpStopReason(result.finishReason, result.cancelled),
      };
    } catch (error) {
      if (inflight.controller.signal.aborted) {
        return { stopReason: "cancelled" };
      }
      if (error instanceof JsonRpcError) throw error;
      throw new AcpProtocolError(
        `session/prompt failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        ACP_RPC_ERRORS.internalError
      );
    } finally {
      if (this.prompts.get(sessionId) === inflight) {
        this.prompts.delete(sessionId);
      }
    }
  }

  private async closeSession(
    params: Record<string, unknown>
  ): Promise<Record<string, never>> {
    this.assertInitialized();
    const sessionId = stringParam(params, "sessionId");
    if (!sessionId) {
      throw new AcpInvalidParamsError(
        "session/close requires a non-empty sessionId"
      );
    }
    await this.stopSessionActivity(sessionId, "ACP session closed");
    this.prompts.delete(sessionId);
    this.sessions.delete(sessionId);
    return {};
  }

  private async cancel(params: Record<string, unknown>): Promise<void> {
    const sessionId = stringParam(params, "sessionId");
    if (!sessionId) return;
    await this.stopSessionActivity(sessionId, "ACP prompt cancelled");
  }

  /**
   * Stop every turn of the session and pause its active goal.
   */
  private async stopSessionActivity(
    sessionId: string,
    reason: string
  ): Promise<void> {
    this.prompts
      .get(sessionId)
      ?.controller.abort(new AcpProtocolError(reason));
    try {
      const cancel = this.runtime.sessions.cancelRunningTurns;
      if (typeof cancel === "function") {
        cancel.call(this.runtime.sessions, sessionId, reason);
      }
    } catch {
      // Stopping turns is best effort; the goal pause still runs below.
    }
    try {
      const goals = this.runtime.goals;
      if (!goals) return;
      const goal = await goals.get(sessionId);
      if (goal?.phase !== "active") return;
      await goals.pause(sessionId, {
        id: goal.id,
        revision: goal.revision,
      });
    } catch {
      // A goal that is already paused or gone needs no second stop.
    }
  }

  private async ensureSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (this.sessions.has(sessionId)) return;
    try {
      await this.runtime.sessions.getSession(sessionId, ...args);
      this.sessions.set(sessionId, { sessionId, cwd: process.cwd() });
    } catch {
      throw new AcpInvalidParamsError(`unknown session: ${sessionId}`);
    }
  }

  private forwardChunk(
    sessionId: string,
    messageId: string,
    chunk: LlmStreamChunk
  ): void {
    switch (chunk.type) {
      case "text-delta":
        if (chunk.text.length > 0) {
          this.notify(sessionId, {
            sessionUpdate: "agent_message_chunk",
            messageId,
            content: { type: "text", text: chunk.text },
          });
        }
        return;
      case "reasoning-delta":
        if (chunk.text.length > 0) {
          this.notify(sessionId, {
            sessionUpdate: "agent_thought_chunk",
            messageId,
            content: { type: "text", text: chunk.text },
          });
        }
        return;
      case "tool-call":
        this.notify(sessionId, {
          sessionUpdate: "tool_call",
          toolCallId: chunk.call.id,
          title: chunk.call.name,
          kind: "other",
          status: "in_progress",
          rawInput: parseToolArguments(chunk.call.arguments),
        });
        return;
      default:
        return;
    }
  }

  private notify(sessionId: string, update: AcpSessionUpdate): void {
    if (this.shuttingDown) return;
    try {
      this.transport.notify("session/update", { sessionId, update });
    } catch {
      return;
    }
  }

  private assertInitialized(): void {
    if (!this.initialized) {
      throw new AcpInvalidRequestError(
        "initialize must be called before this ACP method"
      );
    }
  }

  private assertNotShuttingDown(): void {
    if (this.shuttingDown) {
      throw new AcpProtocolError(
        "ACP server is shutting down",
        ACP_RPC_ERRORS.internalError
      );
    }
  }
}

type ConsoleMethod = (...data: unknown[]) => void;

function redirectConsoleToStderr(): () => void {
  const target = console as unknown as Record<string, ConsoleMethod>;
  const methods = ["log", "info", "debug", "trace", "warn", "error"] as const;
  const originals = new Map<string, ConsoleMethod>();
  for (const method of methods) {
    const original = target[method];
    if (typeof original !== "function") continue;
    originals.set(method, original);
    target[method] = (...data: unknown[]): void => {
      process.stderr.write(`${format(...data)}\n`);
    };
  }
  return () => {
    for (const [method, original] of originals) {
      target[method] = original;
    }
  };
}

export interface AcpStdioOptions {
  input?: Readable;
  output?: Writable;
  exit?: (code: number) => void;
  runtime?: HarnessSdkRuntime;
  boot?: HarnessSdkRuntimeOptions;
  serverInfo?: Partial<AcpAgentInfo>;
  protocolVersion?: number;
  maxSteps?: number;
  provider?: string;
  model?: string;
  onError?: (error: Error) => void;
}

export interface AcpStdioHandle {
  readonly server: AcpJsonRpcServer;
  readonly transport: JsonRpcLineTransport;
  readonly done: Promise<void>;
  shutdown(): Promise<void>;
}

export async function serveAcpStdio(
  options: AcpStdioOptions = {}
): Promise<AcpStdioHandle> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const exit = options.exit ?? ((code: number): void => process.exit(code));
  const report = options.onError ?? (() => undefined);
  const restoreConsole = redirectConsoleToStderr();
  let runtime: HarnessSdkRuntime;
  try {
    runtime =
      options.runtime ??
      (await bootHarnessSdkRuntime({
        ...options.boot,
        profile: options.boot?.profile ?? ACP_PROFILE,
      }));
  } catch (error) {
    restoreConsole();
    throw asHarnessError(
      error,
      "Failed to boot the ACP runtime",
      "AcpRuntimeBootError"
    );
  }
  const stopSignals = endCommandsOnSignal();
  const transport = new JsonRpcLineTransport(input, output);
  const server = new AcpJsonRpcServer(transport, runtime, {
    serverInfo: options.serverInfo,
    protocolVersion: options.protocolVersion,
    maxSteps: options.maxSteps,
    provider: options.provider,
    model: options.model,
  });
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  let exitTask: Promise<void> | undefined;
  const shutdown = (): Promise<void> => {
    exitTask ??= (async () => {
      try {
        await transport.flush();
      } catch (error) {
        report(error instanceof Error ? error : new HarnessError(error));
      }
      try {
        await server.close();
        await runtime.close();
      } catch (error) {
        report(error instanceof Error ? error : new HarnessError(error));
      }
      stopSignals();
      restoreConsole();
      resolveDone();
      exit(0);
    })();
    return exitTask;
  };
  transport.onRequest(async (method, params) => {
    const result = await server.handleRequest(method, params);
    if (method === "shutdown") {
      setImmediate(() => {
        void shutdown();
      });
    }
    return result;
  });
  transport.onNotification((method, params) => {
    server.handleNotification(method, params);
  });
  input.once("end", () => {
    void shutdown();
  });
  transport.start();
  return { server, transport, done, shutdown };
}
