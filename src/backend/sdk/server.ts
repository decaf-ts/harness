import "reflect-metadata";
import type { Readable, Writable } from "node:stream";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../core/context";
import {
  asHarnessError,
  HarnessError,
  SessionNotFoundError,
} from "../../shared/errors";
import { AgentLoopService } from "../core/agent/AgentLoopService";
import type { AgentTurnOptions } from "../core/agent/AgentLoopService";
import {
  EventBus,
  SESSION_EVENT_CHANNEL,
} from "../core/events/EventBus";
import { LlmSelector } from "../core/llm/LlmSelector";
import type { GoalService } from "../core/goal/GoalService";
import { SessionLogService } from "../core/session/SessionLogService";
import { endCommandsOnSignal } from "../core/tools/processTree";
import type { SessionEvent } from "../../shared/session/models";
import { sessionEventTypes } from "../../shared/session/models";
import {
  PresetRegistry,
  STANDARD_PRESET_ID,
  WEB_PRESETS,
  composeAgentPreset,
  type AgentPresetComposition,
  type PresetRow,
  type ResolvedPreset,
} from "../core/preset";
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

/**
 * @description Re-exported core seams consumed by the ACP surface
 * @summary The ACP layer may import only `src/backend/sdk` and `src/shared`; these two
 * bindings are the part of the core runtime it needs, exposed here instead of
 * reaching into `src/backend/core` directly.
 */
export { withHarnessContext } from "../core/context";
export { endCommandsOnSignal };
export type { LlmStreamChunk } from "../core/llm/LlmService";

/**
 * @description Durable event type recording the preset chosen for an SDK session
 * @summary Appended to the session the first time it runs a prompt, so a later
 * turn on the same session reuses the recorded preset instead of the runtime's
 * current selection. Registered as a trace-only session event type.
 * @type {string}
 * @category Sdk
 */
export const SDK_SESSION_PRESET_EVENT_TYPE = "sdk/session-preset";

/**
 * @description Preset surface exposed by the SDK runtime
 * @summary Lists, selects, resolves, and flattens the presets available to SDK
 * sessions. The SDK profile registers {@link WEB_PRESETS}, so the roster matches
 * the Web-equivalent ids; an omitted id everywhere means the currently selected
 * preset.
 * @interface HarnessSdkPresetRuntime
 * @category Sdk
 */
export interface HarnessSdkPresetRuntime {
  /**
   * @description List the registered presets in roster order.
   * @return {PresetRow[]} the preset rows.
   */
  list(): PresetRow[];
  /**
   * @description The preset id new sessions currently default to.
   * @return {string} the selected preset id.
   */
  selectedId(): string;
  /**
   * @description Select the default preset id for new sessions.
   * @param {string} [id] - requested id; omitted keeps the current/default one.
   * @return {string} the id actually selected (invalid requests fall back).
   */
  select(id?: string): string;
  /**
   * @description Resolve a preset to its validated definition.
   * @param {string} [id] - preset id; defaults to the selected preset.
   * @return {ResolvedPreset} the resolved preset.
   */
  resolve(id?: string): ResolvedPreset;
  /**
   * @description Compose a preset into its runtime agent composition.
   * @param {string} [id] - preset id; defaults to the selected preset.
   * @return {AgentPresetComposition} the flattened composition.
   */
  composition(id?: string): AgentPresetComposition;
}

/**
 * @description Minimal goal surface the SDK runtime exposes to transports
 * @summary Lets ACP stop autonomous work of a session by pausing its active
 * goal without importing the core goal service directly.
 * @interface HarnessSdkGoalRuntime
 * @category Sdk
 */
export interface HarnessSdkGoalRuntime {
  get(
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<{ id: string; revision: number; phase: string } | undefined>;
  pause(
    sessionId: string,
    ref: { id: string; revision: number },
    ...args: MaybeContextualArg<any>[]
  ): Promise<unknown>;
}

/**
 * @description Booted SDK runtime surface
 * @summary Exposes the session log, agent loop, event bus, optional preset
 * runtime, optional goal runtime, model selection, and lifecycle close used by
 * the JSON-RPC server.
 * @interface HarnessSdkRuntime
 * @category Sdk
 */
export interface HarnessSdkRuntime {
  /** Durable session log. */
  readonly sessions: SessionLogService;
  /** Agent turn loop. */
  readonly agents: AgentLoopService;
  /** Harness event bus. */
  readonly bus: EventBus;
  /**
   * Preset surface when the profile registered `harness-presets`; absent when
   * presets are unavailable, in which case sessions run without a composed
   * preset.
   */
  readonly presets?: HarnessSdkPresetRuntime;
  /** Goal lifecycle surface when the profile registered `harness-goals`. */
  readonly goals?: HarnessSdkGoalRuntime;
  /** Select the provider/model used by subsequent turns. */
  selectModel?(provider?: string, model?: string): Promise<void>;
  /** Shut the runtime down and release its registrations. */
  close(): Promise<void>;
}

/**
 * @description Options for {@link bootHarnessSdkRuntime}
 * @summary Defaults to the `sdk` profile. `preset` seeds the SDK preset
 * runtime's initial selection and must be one of the registered
 * {@link WEB_PRESETS} ids; an unknown id falls back to the standard preset;
 * `persistence` is passed through to the server bootstrap unchanged.
 * @interface HarnessSdkRuntimeOptions
 * @category Sdk
 */
export interface HarnessSdkRuntimeOptions {
  /** Boot profile; defaults to {@link SDK_PROFILE}. */
  profile?: string;
  /** Initial SDK preset id; defaults to the registry default. */
  preset?: string;
  persistence?: HarnessBootstrapOptions["persistence"];
  /** Extra plugin discovery roots. */
  pluginRoots?: string[];
  /** Plugin ids to enable. */
  enabledPlugins?: string[];
  /** Plugin ids to disable (wins over enabled). */
  disabledPlugins?: string[];
  /** Patch-overlay path or `false` to disable patching. */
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

/**
 * @description Build the SDK preset surface over a preset registry
 * @summary Registers any missing {@link WEB_PRESETS} entries, ensures a default
 * exists, and seeds the selection from `requested` (or the registry default).
 * The returned `dispose` removes only the presets this call added.
 * @param {PresetRegistry} registry - the booted preset registry.
 * @param {string} [requested] - initial preset id.
 * @return {Object} the preset surface and its scoped disposer.
 */
function createSdkPresetRuntime(
  registry: PresetRegistry,
  requested?: string
): { presets: HarnessSdkPresetRuntime; dispose: () => void } {
  const disposers: Array<() => void> = [];
  for (const definition of WEB_PRESETS) {
    if (registry.has(definition.id)) continue;
    disposers.push(registry.register(definition));
  }
  if (registry.defaultId === undefined) {
    registry.setDefault(STANDARD_PRESET_ID);
  }
  const initial = requested ?? registry.defaultId ?? STANDARD_PRESET_ID;
  let selected = registry.has(initial) ? initial : STANDARD_PRESET_ID;
  const presets: HarnessSdkPresetRuntime = {
    list: () => registry.list(),
    selectedId: () => selected,
    select: (id?: string) => {
      const wanted = id ?? registry.defaultId ?? selected;
      if (registry.has(wanted)) selected = wanted;
      return selected;
    },
    resolve: (id?: string) => registry.resolve(id ?? selected),
    composition: (id?: string) =>
      composeAgentPreset(registry.resolve(id ?? selected)),
  };
  return {
    presets,
    dispose: () => {
      while (disposers.length) {
        try {
          disposers.pop()?.();
        } catch {
          continue;
        }
      }
    },
  };
}

/**
 * @description Boot a harness runtime for the SDK transport
 * @summary Boots the harness server with the `sdk` profile (or
 * `options.profile`), passes the persistence, plugin, and patch options through
 * unchanged, then resolves the agent loop, event bus, LLM selector, and preset
 * registry to compose the SDK runtime surface.
 * @param {HarnessSdkRuntimeOptions} [options] - boot profile, plugins,
 * persistence, patch path, and initial preset.
 * @return {Promise<HarnessSdkRuntime>} the booted runtime and its `close` hook.
 * @function bootHarnessSdkRuntime
 * @category Sdk
 */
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
      // The stdio protocols have no method to answer a question.
      listens: false,
    });
    const agents = Service.get<AgentLoopService>("harness-agents");
    const bus = Service.get<EventBus>("harness-event-bus");
    const llm = Service.get<LlmSelector>("harness-llm");
    let goals: HarnessSdkGoalRuntime | undefined;
    try {
      goals = Service.get<GoalService>("harness-goals");
    } catch {
      goals = undefined;
    }
    let presetRuntime:
      | { presets: HarnessSdkPresetRuntime; dispose: () => void }
      | undefined;
    let disposeEventType: (() => void) | undefined;
    try {
      const registry = Service.get<PresetRegistry>("harness-presets");
      presetRuntime = createSdkPresetRuntime(registry, options.preset);
      disposeEventType = sessionEventTypes.register({
        type: SDK_SESSION_PRESET_EVENT_TYPE,
        description:
          "The agent preset an SDK session composed for its turns",
      });
    } catch {
      presetRuntime = undefined;
      disposeEventType = undefined;
    }
    return {
      sessions: server.sessions,
      agents,
      bus,
      ...(presetRuntime === undefined ? {} : { presets: presetRuntime.presets }),
      ...(goals === undefined ? {} : { goals }),
      selectModel: runtimeSelectModel(llm),
      close: async () => {
        try {
          disposeEventType?.();
          presetRuntime?.dispose();
        } finally {
          await server.close();
        }
      },
    };
  } catch (error) {
    throw asHarnessError(
      error,
      "Failed to boot the harness SDK runtime",
      "SdkRuntimeBootError"
    );
  }
}

/**
 * @description Options for {@link HarnessSdkJsonRpcServer}
 * @summary Overrides the advertised server identity and protocol version,
 * caps agent steps per prompt, and seeds the preset selected before the first
 * `initialize` call.
 * @interface HarnessSdkServerOptions
 * @category Sdk
 */
export interface HarnessSdkServerOptions {
  /** Server identity override. */
  serverInfo?: Partial<SdkServerInfo>;
  /** Advertised protocol version override. */
  protocolVersion?: string;
  /** Default maximum agent steps per prompt. */
  maxSteps?: number;
  /** Preset selected at construction, before `initialize`. */
  preset?: string;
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

/**
 * @description Newline-delimited JSON-RPC server over the harness SDK runtime
 * @summary Implements `initialize`, `ping`, `session/prompt`, and `shutdown`,
 * streams `session.event` notifications, and pins each session to the agent
 * preset it composed on its first prompt.
 * @class HarnessSdkJsonRpcServer
 * @extends Service
 * @category Sdk
 */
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
    this.runtime.presets?.select(options.preset);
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

  /**
   * @description Handle the SDK `initialize` request
   * @summary Negotiates the protocol version, applies optional provider/model
   * selection, and selects the requested preset (returning the selected id).
   * @param {Record<string, unknown>} params - JSON-RPC initialize params.
   * @return {Promise<unknown>} the {@link InitializeResult} payload.
   */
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
    const preset = this.runtime.presets?.select(stringParam(params, "preset"));
    this.initialized = true;
    return {
      serverInfo: { ...this.serverInfo },
      protocolVersion,
      ...(preset === undefined ? {} : { preset }),
    };
  }

  /**
   * @description Handle the SDK `session/prompt` request
   * @summary Ensures the session exists, resolves and pins its preset, then
   * runs one agent turn and reports text, steps, event count, and the composed
   * preset id.
   * @param {Record<string, unknown>} params - JSON-RPC prompt params.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<SessionPromptResult>} the turn result.
   */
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
    const composition = await this.resolveSessionPreset(sessionId, ...args);
    const options: AgentTurnOptions = {
      model: this.model,
      maxSteps: this.options.maxSteps,
    };
    if (composition?.systemPrompt) {
      options.systemPrompt = composition.systemPrompt;
    }
    const result = await this.runtime.agents.runTurn(
      sessionId,
      prompt,
      options,
      ...args
    );
    return {
      sessionId,
      turnId: result.turnId,
      finishReason: result.finishReason,
      text: responseText(result.response?.message),
      steps: result.steps,
      events: result.events.length,
      ...(composition === undefined ? {} : { preset: composition.id }),
    };
  }

  /**
   * @description Resolve the preset composition for a session's next turn
   * @summary Prefers the preset recorded on the session, falling back to the
   * runtime's current selection; records the chosen id on first use so later
   * turns stay pinned to it. Returns `undefined` when no preset surface exists
   * or the preset cannot be composed.
   * @param {string} sessionId - the session being prompted.
   * @param {Array} args - trailing contextual arguments.
   * @return {Promise<AgentPresetComposition | undefined>} the session preset.
   */
  private async resolveSessionPreset(
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<AgentPresetComposition | undefined> {
    const presets = this.runtime.presets;
    if (!presets) return undefined;
    const recorded = await this.recordedSessionPreset(sessionId, ...args);
    const id = recorded ?? presets.selectedId();
    if (recorded === undefined) {
      await this.persistSessionPreset(sessionId, id, ...args);
    }
    try {
      return presets.composition(id);
    } catch {
      return undefined;
    }
  }

  /**
   * @description Read the last preset recorded on a session
   * @summary Scans session history backwards for the newest
   * `sdk/session-preset` event and returns its preset id.
   * @param {string} sessionId - the session to inspect.
   * @param {Array} args - trailing contextual arguments.
   * @return {Promise<string | undefined>} the recorded preset id, if any.
   */
  private async recordedSessionPreset(
    sessionId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<string | undefined> {
    try {
      const history = await this.runtime.sessions.history(sessionId, ...args);
      for (let index = history.length - 1; index >= 0; index -= 1) {
        const event = history[index];
        if (event.type !== SDK_SESSION_PRESET_EVENT_TYPE) continue;
        const preset = (event.payload as Record<string, any> | undefined)
          ?.preset;
        if (typeof preset === "string" && preset.length > 0) return preset;
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  /**
   * @description Record the preset chosen for a session
   * @summary Appends one `sdk/session-preset` event; a failed append is
   * swallowed so preset bookkeeping never blocks a turn.
   * @param {string} sessionId - the session being pinned.
   * @param {string} preset - the preset id to record.
   * @param {Array} args - trailing contextual arguments.
   * @return {Promise<void>} resolves after the best-effort append.
   */
  private async persistSessionPreset(
    sessionId: string,
    preset: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    try {
      await this.runtime.sessions.append(
        sessionId,
        SDK_SESSION_PRESET_EVENT_TYPE,
        { preset },
        ...args
      );
    } catch {
      return;
    }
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

/**
 * @description Options for {@link serveSdkStdio}
 * @summary Reuse an existing runtime (`runtime`) or boot one from `boot`, and
 * override the transport streams, server identity, step cap, and initial
 * preset.
 * @interface SdkStdioOptions
 * @category Sdk
 */
export interface SdkStdioOptions {
  /** Input stream; defaults to `process.stdin`. */
  input?: Readable;
  /** Output stream; defaults to `process.stdout`. */
  output?: Writable;
  /** Exit callback; defaults to `process.exit`. */
  exit?: (code: number) => void;
  /** Existing runtime to serve instead of booting one. */
  runtime?: HarnessSdkRuntime;
  /** Boot options when no runtime is supplied. */
  boot?: HarnessSdkRuntimeOptions;
  /** Server identity override. */
  serverInfo?: Partial<SdkServerInfo>;
  /** Advertised protocol version override. */
  protocolVersion?: string;
  /** Default maximum agent steps per prompt. */
  maxSteps?: number;
  /** Initial preset selected before `initialize`; defaults to the boot default. */
  preset?: string;
  /** Reporter for shutdown-time transport/server failures. */
  onError?: (error: Error) => void;
}

/**
 * @description Live handle for a served SDK stdio transport
 * @summary Exposes the JSON-RPC server and line transport, a `done` promise that
 * settles after shutdown, and a `shutdown` that flushes the transport and stops
 * the server once.
 * @interface SdkStdioHandle
 * @category Sdk
 */
export interface SdkStdioHandle {
  readonly server: HarnessSdkJsonRpcServer;
  readonly transport: JsonRpcLineTransport;
  readonly done: Promise<void>;
  shutdown(): Promise<void>;
}

/**
 * @description Serve the harness over a JSON-RPC line transport
 * @summary Reuses `options.runtime` or boots one from `options.boot`, then wires
 * a {@link HarnessSdkJsonRpcServer} over the input/output streams. Shutdown
 * flushes the transport, stops the server, and invokes the exit callback.
 * @param {SdkStdioOptions} [options] - streams, runtime/boot source, server
 * identity, step cap, preset, and error reporter.
 * @return {Promise<SdkStdioHandle>} the running transport handle.
 * @function serveSdkStdio
 * @category Sdk
 */
export async function serveSdkStdio(
  options: SdkStdioOptions = {}
): Promise<SdkStdioHandle> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const exit = options.exit ?? ((code: number): void => process.exit(code));
  const report = options.onError ?? (() => undefined);
  const runtime =
    options.runtime ?? (await bootHarnessSdkRuntime(options.boot));
  const stopSignals = endCommandsOnSignal();
  const transport = new JsonRpcLineTransport(input, output);
  const server = new HarnessSdkJsonRpcServer(transport, runtime, {
    serverInfo: options.serverInfo,
    protocolVersion: options.protocolVersion,
    maxSteps: options.maxSteps,
    preset: options.preset,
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
      stopSignals();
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
