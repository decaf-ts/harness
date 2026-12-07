import "reflect-metadata";
import type { Readable, Writable } from "node:stream";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../core/context";
import {
  asHarnessError,
  HarnessError,
  SessionNotFoundError,
} from "../core/errors";
import { AgentLoopService } from "../core/agent/AgentLoopService";
import {
  EventBus,
  SESSION_EVENT_CHANNEL,
} from "../core/events/EventBus";
import { LlmSelector } from "../core/llm/LlmSelector";
import { SessionLogService } from "../core/session/SessionLogService";
import type { SessionEvent } from "../core/session/models";
import {
  bootstrapHarnessServer,
  type HarnessBootstrapOptions,
} from "../server/bootstrap";
import {
  JsonRpcError,
  JsonRpcLineTransport,
  negotiateProtocolVersion,
  SDK_PROTOCOL_VERSION,
  SDK_RPC_ERRORS,
  SDK_SERVER_NAME,
  type SdkNotificationMap,
  type SdkServerInfo,
  type SdkSessionEvent,
  type SessionPromptResult,
} from "./protocol";

export interface HarnessSdkRuntime {
  readonly sessions: SessionLogService;
  readonly agents: AgentLoopService;
  readonly bus: EventBus;
  selectModel?(provider?: string, model?: string): Promise<void>;
  close(): Promise<void>;
}

export interface HarnessSdkRuntimeOptions {
  profile?: string;
  persistence?: HarnessBootstrapOptions["persistence"];
  pluginRoots?: string[];
  enabledPlugins?: string[];
  disabledPlugins?: string[];
  patchPath?: string | false;
}

export const SDK_PROFILE = "sdk";

function runtimeSelectModel(
  llm: LlmSelector
): (provider?: string, model?: string) => Promise<void> {
  return async (provider?: string, model?: string): Promise<void> => {
    if (!provider) return;
    await llm.selectProvider(provider, model ? { model } : {});
  };
}

export async function bootHarnessSdkRuntime(
  options: HarnessSdkRuntimeOptions = {}
): Promise<HarnessSdkRuntime> {
  try {
    const server = await bootstrapHarnessServer({
      profile: options.profile ?? SDK_PROFILE,
      persistence: options.persistence,
      pluginRoots: options.pluginRoots,
      enabledPlugins: options.enabledPlugins,
      disabledPlugins: options.disabledPlugins,
      patchPath: options.patchPath,
    });
    const agents = Service.get<AgentLoopService>("harness-agents");
    const bus = Service.get<EventBus>("harness-event-bus");
    const llm = Service.get<LlmSelector>("harness-llm");
    return {
      sessions: server.sessions,
      agents,
      bus,
      selectModel: runtimeSelectModel(llm),
      close: () => server.close(),
    };
  } catch (error) {
    throw asHarnessError(
      error,
      "Failed to boot the harness SDK runtime",
      "SdkRuntimeBootError"
    );
  }
}

export interface HarnessSdkServerOptions {
  serverInfo?: Partial<SdkServerInfo>;
  protocolVersion?: string;
  maxSteps?: number;
}

function projectSessionEvent(event: SessionEvent): SdkSessionEvent {
  return {
    id: String(event.id),
    sessionId: String(event.sessionId),
    seq: Number(event.seq),
    type: String(event.type),
    payload:
      event.payload && typeof event.payload === "object"
        ? (event.payload as Record<string, unknown>)
        : {},
    ts: Number(event.ts),
  };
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

function promptText(params: Record<string, unknown>): string {
  const direct = stringParam(params, "prompt");
  if (direct) return direct;
  const blocks = params.contentBlocks;
  if (!Array.isArray(blocks)) return "";
  return blocks
    .filter(
      (block): block is { text?: string } =>
        !!block &&
        typeof block === "object" &&
        typeof (block as { text?: unknown }).text === "string"
    )
    .map((block) => block.text ?? "")
    .join("");
}

function responseText(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  const content = (message as { content?: unknown }).content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { text?: string } =>
        !!block &&
        typeof block === "object" &&
        typeof (block as { text?: unknown }).text === "string"
    )
    .map((block) => block.text ?? "")
    .join("");
}

function deriveTitle(prompt: string): string {
  const firstLine = prompt
    .split(/\r?\n/u)
    .find((line) => line.trim().length > 0);
  const title = (firstLine ?? "sdk session").trim();
  return title.length > 80 ? `${title.slice(0, 77)}...` : title;
}

export class HarnessSdkJsonRpcServer extends Service {
  private readonly transport: JsonRpcLineTransport;
  private readonly runtime: HarnessSdkRuntime;
  private readonly options: HarnessSdkServerOptions;
  private readonly subscription: { unsubscribe(): void };
  private readonly serverInfo: SdkServerInfo;
  private readonly protocolVersion: string;
  private initialized = false;
  private model?: string;
  private shuttingDown = false;
  private shutdownTask?: Promise<void>;

  constructor(
    transport: JsonRpcLineTransport,
    runtime: HarnessSdkRuntime,
    options: HarnessSdkServerOptions = {}
  ) {
    super();
    this.transport = transport;
    this.runtime = runtime;
    this.options = options;
    this.serverInfo = {
      name: options.serverInfo?.name ?? SDK_SERVER_NAME,
      version: options.serverInfo?.version ?? "0.1.0",
    };
    this.protocolVersion = options.protocolVersion ?? SDK_PROTOCOL_VERSION;
    this.subscription = this.runtime.bus
      .observable<SessionEvent>(SESSION_EVENT_CHANNEL)
      .subscribe((event) => {
        this.notifySessionEvent(event);
      });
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
    log.debug(`Handling SDK JSON-RPC request "${method}"`);
    switch (method) {
      case "initialize":
        return this.initialize(params);
      case "ping":
        return { pong: true, at: Date.now() };
      case "session/prompt":
        return this.prompt(params, ...args);
      case "shutdown":
        this.shuttingDown = true;
        return {};
      default:
        throw new JsonRpcError(
          `Unknown SDK JSON-RPC method "${method}"`,
          SDK_RPC_ERRORS.methodNotFound
        );
    }
  }

  async shutdown(): Promise<void> {
    this.shutdownTask ??= (async () => {
      this.shuttingDown = true;
      this.subscription.unsubscribe();
      await this.runtime.close();
    })();
    return this.shutdownTask;
  }

  private async initialize(
    params: Record<string, unknown>
  ): Promise<unknown> {
    if (this.shuttingDown) {
      throw new JsonRpcError(
        "SDK runtime is shutting down",
        SDK_RPC_ERRORS.internalError
      );
    }
    const requested = stringParam(params, "protocolVersion");
    const protocolVersion = negotiateProtocolVersion(
      requested,
      this.protocolVersion
    );
    const provider = stringParam(params, "provider");
    const model = stringParam(params, "model");
    if (provider || model) {
      await this.runtime.selectModel?.(provider, model);
    }
    if (model) this.model = model;
    this.initialized = true;
    return {
      serverInfo: { ...this.serverInfo },
      protocolVersion,
    };
  }

  private async prompt(
    params: Record<string, unknown>,
    ...args: MaybeContextualArg<any>
  ): Promise<SessionPromptResult> {
    if (!this.initialized) {
      throw new JsonRpcError(
        "initialize must be called before session/prompt",
        SDK_RPC_ERRORS.invalidRequest
      );
    }
    if (this.shuttingDown) {
      throw new JsonRpcError(
        "SDK runtime is shutting down",
        SDK_RPC_ERRORS.internalError
      );
    }
    const sessionId = stringParam(params, "sessionId");
    if (!sessionId) {
      throw new JsonRpcError(
        "session/prompt requires a non-empty sessionId",
        SDK_RPC_ERRORS.invalidRequest
      );
    }
    const prompt = promptText(params);
    if (!prompt.trim()) {
      throw new JsonRpcError(
        "session/prompt requires prompt text",
        SDK_RPC_ERRORS.invalidRequest
      );
    }
    await this.ensureSession(sessionId, params, ...args);
    const result = await this.runtime.agents.runTurn(
      sessionId,
      prompt,
      { model: this.model, maxSteps: this.options.maxSteps },
      ...args
    );
    return {
      sessionId,
      turnId: result.turnId,
      finishReason: result.finishReason,
      text: responseText(result.response?.message),
      steps: result.steps,
      events: result.events.length,
    };
  }

  private async ensureSession(
    sessionId: string,
    params: Record<string, unknown>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    try {
      await this.runtime.sessions.getSession(sessionId, ...args);
    } catch (error) {
      if (!(error instanceof SessionNotFoundError)) throw error;
      const title = stringParam(params, "title") ?? deriveTitle(promptText(params));
      await this.runtime.sessions.createSession(
        { sessionId, title, model: this.model },
        ...args
      );
    }
  }

  private notifySessionEvent(event: SessionEvent): void {
    if (this.shuttingDown || !this.initialized) return;
    const payload: SdkNotificationMap["session.event"] = {
      sessionId: String(event.sessionId),
      event: projectSessionEvent(event),
    };
    try {
      this.transport.notify("session.event", payload);
    } catch {
      return;
    }
  }
}

export interface SdkStdioOptions {
  input?: Readable;
  output?: Writable;
  exit?: (code: number) => void;
  runtime?: HarnessSdkRuntime;
  boot?: HarnessSdkRuntimeOptions;
  serverInfo?: Partial<SdkServerInfo>;
  protocolVersion?: string;
  maxSteps?: number;
  onError?: (error: Error) => void;
}

export interface SdkStdioHandle {
  readonly server: HarnessSdkJsonRpcServer;
  readonly transport: JsonRpcLineTransport;
  readonly done: Promise<void>;
  shutdown(): Promise<void>;
}

export async function serveSdkStdio(
  options: SdkStdioOptions = {}
): Promise<SdkStdioHandle> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const exit = options.exit ?? ((code: number): void => process.exit(code));
  const report = options.onError ?? (() => undefined);
  const runtime =
    options.runtime ?? (await bootHarnessSdkRuntime(options.boot));
  const transport = new JsonRpcLineTransport(input, output);
  const server = new HarnessSdkJsonRpcServer(transport, runtime, {
    serverInfo: options.serverInfo,
    protocolVersion: options.protocolVersion,
    maxSteps: options.maxSteps,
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
        await server.shutdown();
      } catch (error) {
        report(error instanceof Error ? error : new HarnessError(error));
      }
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
  input.once("end", () => {
    void shutdown();
  });
  transport.start();
  return {
    server,
    transport,
    done,
    shutdown,
  };
}
