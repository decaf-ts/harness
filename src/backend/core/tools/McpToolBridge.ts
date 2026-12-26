import { HarnessError } from "../../../shared/errors";
import type {
  SessionConnectorInfo,
  SessionConnectorReason,
  SessionConnectorsAnswer,
} from "../../../shared/session/info";
import { childEnvironment, isolatedEnvironment } from "./childEnvironment";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "./Tool";
import type { ToolRegistry } from "./ToolRegistry";

/**
 * @description One MCP content block as returned by `tools/call`
 * @summary Structural copy of the integrations MCP shape so the harness does
 * not link the package at module load time.
 * @interface McpContentBlockLike
 * @category Tools
 */
export interface McpContentBlockLike {
  type: string;
  [key: string]: unknown;
}

/**
 * @description Normalized result of one MCP tool call
 * @interface McpToolResultLike
 * @category Tools
 */
export interface McpToolResultLike {
  content?: McpContentBlockLike[];
  isError?: boolean;
  structuredContent?: unknown;
}

/**
 * @description One tool exposed under a collision-free public name
 * @interface McpRegisteredToolLike
 * @category Tools
 */
export interface McpRegisteredToolLike {
  serverName: string;
  rawName: string;
  publicName: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

/**
 * @description Management view of one MCP server
 * @interface McpServerViewLike
 * @category Tools
 */
export interface McpServerViewLike {
  name: string;
  transport: "stdio" | "streamable-http";
  enabled: boolean;
  status: {
    state: string;
    toolCount: number;
    lastError?: string;
  };
}

/**
 * @description Server configuration accepted by the MCP manager
 * @interface McpServerConfigLike
 * @category Tools
 */
export interface McpServerConfigLike {
  transport: "stdio" | "streamable-http";
  serverName: string;
  /** `false` never connects; the connector is answered as `off`. */
  enabled?: boolean;
  [key: string]: unknown;
}

/**
 * @description Structural view of the integrations MCP manager
 * @summary Kept structural so the harness can build and unit-test before the
 * integrations release that exports `mcp` is installed.
 * @interface McpManagerLike
 * @category Tools
 */
export interface McpManagerLike {
  addServer(
    config: McpServerConfigLike,
    options?: { enabled?: boolean }
  ): Promise<McpServerViewLike>;
  removeServer(name: string): Promise<void>;
  enableServer(name: string): Promise<McpServerViewLike>;
  disableServer(name: string): Promise<McpServerViewLike>;
  restartServer(name: string): Promise<McpServerViewLike>;
  listServers(): McpServerViewLike[];
  getServer(name: string): McpServerViewLike | undefined;
  listTools(): McpRegisteredToolLike[];
  callTool(
    serverName: string,
    rawName: string,
    args: Record<string, any>
  ): Promise<McpToolResultLike>;
  dispose?(): Promise<void>;
}

/**
 * @description Module shape exported by `@decaf-ts/integrations`
 * @interface McpModuleLike
 * @category Tools
 */
export interface McpModuleLike {
  McpManager: new (options?: Record<string, unknown>) => McpManagerLike;
  defaultTransportFactory?: (
    config: McpServerConfigLike,
    options: Record<string, unknown>
  ) => unknown;
}

/**
 * @description Loader for the packaged MCP manager
 * @typedef McpModuleLoader
 * @category Tools
 */
export type McpModuleLoader = () => Promise<McpModuleLike>;

/**
 * @description Load the packaged MCP manager from `@decaf-ts/integrations`
 * @summary Imported lazily through a variable specifier so the harness can
 * build and unit-test before the integrations release that exports `mcp`.
 * @returns {Promise<McpModuleLike>} the module namespace.
 * @throws {HarnessError} `McpRegistryUnavailableError` when the export is
 * missing.
 * @function loadPackagedMcpModule
 * @category Tools
 */
export async function loadPackagedMcpModule(): Promise<McpModuleLike> {
  const specifier: string = "@decaf-ts/integrations";
  let module: Record<string, unknown>;
  try {
    module = (await import(specifier)) as Record<string, unknown>;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HarnessError(
      `failed to load the packaged MCP manager from ${specifier}: ${detail}`,
      "McpRegistryUnavailableError",
      500
    );
  }
  const Constructor = module.McpManager;
  if (typeof Constructor !== "function") {
    throw new HarnessError(
      `${specifier} does not export the MCP manager (McpManager)`,
      "McpRegistryUnavailableError",
      500
    );
  }
  const factory = module.defaultTransportFactory;
  return {
    McpManager: Constructor as McpModuleLike["McpManager"],
    ...(typeof factory === "function"
      ? {
          defaultTransportFactory:
            factory as NonNullable<McpModuleLike["defaultTransportFactory"]>,
        }
      : {}),
  };
}

/**
 * @description Harness tool backed by one MCP server tool
 * @summary Declares the public, namespaced name and the server's input schema,
 * requires approval so every call traverses the guard pipeline, and renders the
 * MCP result into model-facing text.
 * @class McpTool
 * @extends Tool
 * @category Tools
 */
export class McpTool extends Tool {
  readonly name: string;
  readonly description: string;
  readonly parameters: JsonSchema;
  override readonly requiresApproval = true;

  constructor(
    private readonly manager: McpManagerLike,
    private readonly tool: McpRegisteredToolLike
  ) {
    super();
    this.name = tool.publicName;
    this.description = tool.description;
    this.parameters = normalizeSchema(tool.inputSchema);
  }

  /**
   * @description Forward the call to the owning MCP server
   * @param {Record<string, any>} args - decoded model arguments.
   * @param {ToolExecutionContext} context - harness execution context; an
   * already-aborted signal short-circuits before the server is called.
   * @returns {Promise<ToolOutput>} the rendered MCP result.
   */
  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    context?.signal?.throwIfAborted?.();
    const result = await this.manager.callTool(
      this.tool.serverName,
      this.tool.rawName,
      args ?? {}
    );
    return {
      content: renderMcpContent(result),
      isError: result.isError === true,
    };
  }
}

/**
 * @description Keep the model-facing tool bridge in sync with the manager
 * @summary Registers one {@link McpTool} per discovered MCP tool and withdraws
 * tools whose server was disabled, restarted, or removed. Public names are
 * namespaced per server, so same-named MCP tools on different servers stay
 * distinct.
 * @class McpToolBridge
 * @category Tools
 */
export class McpToolBridge {
  private readonly disposers = new Map<string, () => void>();

  constructor(
    private readonly tools: ToolRegistry,
    private readonly manager: McpManagerLike
  ) {}

  /**
   * @description Register and connect one server, then sync its tools
   * @param {McpServerConfigLike} config - the server configuration; `enabled: false` registers it off and never connects.
   * @param {...any} context - optional decaf context arguments.
   * @returns {Promise<McpServerViewLike[]>} the current server views.
   */
  async addServer(
    config: McpServerConfigLike,
    ...context: any[]
  ): Promise<McpServerViewLike[]> {
    await this.manager.addServer(config, { enabled: config.enabled !== false });
    this.sync(...context);
    return this.manager.listServers();
  }

  /**
   * @description Remove a server, then withdraw its tools
   * @param {string} name - the server name.
   * @param {...any} context - optional decaf context arguments.
   * @returns {Promise<void>}
   */
  async removeServer(name: string, ...context: any[]): Promise<void> {
    await this.manager.removeServer(name);
    this.sync(...context);
  }

  /**
   * @description Enable a server, then sync its tools
   * @param {string} name - the server name.
   * @param {...any} context - optional decaf context arguments.
   * @returns {Promise<McpServerViewLike[]>} the current server views.
   */
  async enableServer(
    name: string,
    ...context: any[]
  ): Promise<McpServerViewLike[]> {
    await this.manager.enableServer(name);
    this.sync(...context);
    return this.manager.listServers();
  }

  /**
   * @description Disable a server, then withdraw its tools
   * @param {string} name - the server name.
   * @param {...any} context - optional decaf context arguments.
   * @returns {Promise<McpServerViewLike[]>} the current server views.
   */
  async disableServer(
    name: string,
    ...context: any[]
  ): Promise<McpServerViewLike[]> {
    await this.manager.disableServer(name);
    this.sync(...context);
    return this.manager.listServers();
  }

  /**
   * @description Rebuild a server, then re-sync its tools
   * @param {string} name - the server name.
   * @param {...any} context - optional decaf context arguments.
   * @returns {Promise<McpServerViewLike[]>} the current server views.
   */
  async restartServer(
    name: string,
    ...context: any[]
  ): Promise<McpServerViewLike[]> {
    await this.manager.restartServer(name);
    this.sync(...context);
    return this.manager.listServers();
  }

  /**
   * @description Reconcile registered tools with the manager's current tool set
   * @param {...any} context - optional decaf context arguments.
   * @returns {string[]} the public names now registered by the bridge.
   */
  sync(...context: any[]): string[] {
    const desired = this.manager.listTools();
    const desiredNames = new Set(desired.map((tool) => tool.publicName));
    for (const [name, dispose] of [...this.disposers]) {
      if (!desiredNames.has(name)) {
        dispose();
        this.disposers.delete(name);
      }
    }
    for (const tool of desired) {
      if (this.disposers.has(tool.publicName)) continue;
      const dispose = this.tools.register(
        new McpTool(this.manager, tool),
        ...context
      );
      this.disposers.set(tool.publicName, dispose);
    }
    return [...this.disposers.keys()];
  }

  /**
   * @description List the tools the bridge currently registers
   * @returns {McpRegisteredToolLike[]} the manager's tool descriptors.
   */
  listRegistered(): McpRegisteredToolLike[] {
    return this.manager.listTools();
  }

  /**
   * @description Withdraw every bridge registration and dispose the manager
   * @returns {Promise<void>}
   */
  async dispose(): Promise<void> {
    for (const dispose of this.disposers.values()) dispose();
    this.disposers.clear();
    if (typeof this.manager.dispose === "function") {
      await this.manager.dispose();
    }
  }
}

/**
 * @description Parse MCP server configs from an environment map
 * @summary Accepts `HARNESS__MCP__SERVERS` as either a JSON array of server
 * configs or a JSON object keyed by server name. An absent value yields no
 * servers; a malformed value fails loud so a typo cannot silently disable MCP.
 * @param {NodeJS.ProcessEnv} env - environment to read.
 * @returns {McpServerConfigLike[]} the parsed configs.
 * @throws {HarnessError} `ConfigurationError` on malformed JSON or shape.
 * @function parseMcpServerConfigs
 * @category Tools
 */
export function parseMcpServerConfigs(
  env: NodeJS.ProcessEnv = process.env
): McpServerConfigLike[] {
  const raw = env.HARNESS__MCP__SERVERS;
  if (raw === undefined || raw.trim().length === 0) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HarnessError(
      "HARNESS__MCP__SERVERS must be valid JSON",
      "ConfigurationError",
      400
    );
  }
  if (Array.isArray(parsed)) {
    return parsed.map((entry, index) =>
      assertConfig(entry, `HARNESS__MCP__SERVERS[${index}]`)
    );
  }
  if (parsed && typeof parsed === "object") {
    return Object.entries(parsed as Record<string, unknown>).map(
      ([name, entry]) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          throw new HarnessError(
            `HARNESS__MCP__SERVERS.${name} must be an object`,
            "ConfigurationError",
            400
          );
        }
        const record = entry as Record<string, unknown>;
        return assertConfig(
          { serverName: name, ...record },
          `HARNESS__MCP__SERVERS.${name}`
        );
      }
    );
  }
  throw new HarnessError(
    "HARNESS__MCP__SERVERS must be a JSON array or object",
    "ConfigurationError",
    400
  );
}

/**
 * @description One failure of a connector, without its message
 * @summary `name` is absent when the manager could not be loaded or the setting could not be read.
 * @interface McpConnectorFailure
 * @category Tools
 */
export interface McpConnectorFailure {
  /** The server name of the setting, when the failure belongs to one server. */
  name?: string;
  /** The closed reason, or `configuration` when the setting cannot be read. */
  reason: SessionConnectorReason | "configuration";
  /** HTTP number when the server answered one. */
  status?: number;
}

const REASON_BY_MCP_CODE: Record<string, SessionConnectorReason> = {
  MCP_TIMEOUT: "timeout",
  MCP_PROTOCOL_ERROR: "protocol",
  MCP_CONNECTION_ERROR: "connection",
};

function httpStatusOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const record = error as Record<string, unknown>;
  const response = record.response as Record<string, unknown> | undefined;
  for (const value of [
    record.status,
    record.statusCode,
    response && typeof response === "object" ? response.status : undefined,
  ]) {
    if (typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599) {
      return value;
    }
  }
  const message = typeof record.message === "string" ? record.message : "";
  const match = /\bresponded\s+(\d{3})\b/i.exec(message);
  if (match) {
    const status = Number(match[1]);
    if (status >= 100 && status <= 599) return status;
  }
  return undefined;
}

/**
 * @description Map a connector startup failure to the closed reason list
 * @summary Reads only `mcpCode` and the HTTP number; the error message goes nowhere. `MCP_TIMEOUT`
 * is `timeout`, `MCP_PROTOCOL_ERROR` is `protocol`, `MCP_CONNECTION_ERROR` is `connection` except
 * for an HTTP 401 or 403 answer, which is `refused` with its status; every other failure is `unknown`.
 * @param {unknown} error - the failure thrown by the MCP manager.
 * @returns {{ reason: SessionConnectorReason, status?: number }} the reason and the HTTP number when there was one.
 * @function describeConnectorFailure
 * @category Tools
 */
export function describeConnectorFailure(error: unknown): {
  reason: SessionConnectorReason;
  status?: number;
} {
  const status = httpStatusOf(error);
  if (status === 401 || status === 403) return { reason: "refused", status };
  const code =
    error && typeof error === "object"
      ? (error as { mcpCode?: unknown }).mcpCode
      : undefined;
  const mapped =
    typeof code === "string" && REASON_BY_MCP_CODE[code]
      ? REASON_BY_MCP_CODE[code]
      : status !== undefined
        ? "connection"
        : "unknown";
  return status === undefined ? { reason: mapped } : { reason: mapped, status };
}

/**
 * @description The log line of one connector failure
 * @summary Names the server and its reason only; never a message, address, command or environment value.
 * @param {McpConnectorFailure} failure - the failure.
 * @returns {string} the line to log.
 * @function connectorFailureMessage
 * @category Tools
 */
export function connectorFailureMessage(failure: McpConnectorFailure): string {
  return failure.name
    ? `MCP connector "${failure.name}" failed: ${failure.reason}`
    : `MCP connectors failed: ${failure.reason}`;
}

/**
 * @description Register MCP tools from the environment and return a handle
 * @summary Loads the packaged manager lazily and connects each configured server by itself: a failure
 * goes on to the next server and is kept on the handle, in `lastError()` and in the connector answer.
 * A failure is recorded per configured entry and answered before any fallback; a configured server
 * joins its manager view by the trimmed name the manager uses. Each server's tools are registered on the supplied registry. With no
 * configured servers this is a cheap no-op. An invalid setting or a manager that cannot be loaded is
 * captured on the handle instead of rejecting unhandled.
 * @param {ToolRegistry} tools - the harness registry to register tools on.
 * @param {Object} [options] - config override, resolver, loader, and error hooks.
 * @returns {Object} the bundle handle: disposer, `ready`, `lastError()` and `connectors()`.
 * @function registerMcpBundle
 * @category Tools
 */
export function registerMcpBundle(
  tools: ToolRegistry,
  options: {
    configs?: McpServerConfigLike[];
    resolver?: Record<string, unknown>;
    loader?: McpModuleLoader;
    env?: NodeJS.ProcessEnv;
    onError?: (error: unknown) => void;
    onFailure?: (failure: McpConnectorFailure) => void;
  } = {}
): {
  dispose: () => void;
  ready: Promise<void>;
  lastError: () => unknown;
  connectors: () => SessionConnectorsAnswer;
} {
  let disposed = false;
  let failure: unknown;
  let configs: McpServerConfigLike[] | undefined;
  let configurationFailed = false;
  let unavailable = false;
  let manager: McpManagerLike | undefined;
  const serverFailures = new Map<number, unknown>();
  const localDisposers: Array<() => void> = [];
  const ready = (async () => {
    try {
      configs =
        options.configs ?? parseMcpServerConfigs(options.env ?? process.env);
    } catch (error: unknown) {
      configurationFailed = true;
      failure = error;
      options.onFailure?.({ reason: "configuration" });
      if (options.onError) options.onError(error);
      throw error;
    }
    if (configs.length === 0) return;
    let module: McpModuleLike;
    try {
      module = await (options.loader ?? loadPackagedMcpModule)();
    } catch (error: unknown) {
      unavailable = true;
      failure = error;
      options.onFailure?.({ reason: "unavailable" });
      if (options.onError) options.onError(error);
      throw error;
    }
    const baseFactory = module.defaultTransportFactory;
    const managerOptions: Record<string, unknown> = {
      ...(options.resolver ? { resolver: options.resolver } : {}),
      ...(typeof baseFactory === "function"
        ? {
            transportFactory: (
              config: McpServerConfigLike,
              transportOptions: Record<string, unknown>
            ) => {
              if (config?.transport !== "stdio") {
                return baseFactory(config, transportOptions);
              }
              const env = isolatedEnvironment(
                childEnvironment(
                  ((config as Record<string, any>).env ?? {}) as NodeJS.ProcessEnv
                )
              );
              return baseFactory(
                { ...config, env: env as Record<string, string> },
                transportOptions
              );
            },
          }
        : {}),
    };
    const created = new module.McpManager(managerOptions);
    if (disposed) {
      if (typeof created.dispose === "function") await created.dispose();
      return;
    }
    manager = created;
    const bridge = new McpToolBridge(tools, created);
    localDisposers.push(() => {
      void bridge.dispose();
    });
    for (let index = 0; index < configs.length; index += 1) {
      if (disposed) return;
      const config = configs[index];
      try {
        await bridge.addServer(config);
      } catch (error: unknown) {
        failure = error;
        serverFailures.set(index, error);
        options.onFailure?.({
          name: config.serverName,
          ...describeConnectorFailure(error),
        });
        if (options.onError) options.onError(error);
      }
    }
  })();
  ready.catch(() => undefined);
  const connectors = (): SessionConnectorsAnswer => {
    if (configurationFailed) return { connectors: [], failed: "configuration" };
    const views = new Map(
      (manager?.listServers() ?? []).map((view) => [view.name, view])
    );
    return {
      connectors: (configs ?? []).map((config, index): SessionConnectorInfo => {
        const name = config.serverName;
        if (config.enabled === false) return { name, state: "off" };
        if (serverFailures.has(index)) {
          return {
            name,
            state: "failed",
            ...describeConnectorFailure(serverFailures.get(index)),
          };
        }
        const view = views.get(name.trim());
        if (view) {
          if (view.status.state === "connected") return { name, state: "connected" };
          if (view.status.state === "connecting") return { name, state: "connecting" };
          if (view.status.state === "failed") {
            return {
              name,
              state: "failed",
              ...describeConnectorFailure(serverFailures.get(index)),
            };
          }
          return { name, state: "off" };
        }
        if (unavailable) return { name, state: "failed", reason: "unavailable" };
        return { name, state: "connecting" };
      }),
    };
  };
  return {
    dispose: () => {
      disposed = true;
      while (localDisposers.length > 0) {
        const next = localDisposers.pop();
        if (next) next();
      }
    },
    ready,
    lastError: () => failure,
    connectors,
  };
}

function assertConfig(
  entry: unknown,
  path: string
): McpServerConfigLike {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new HarnessError(
      `${path} must be an MCP server config object`,
      "ConfigurationError",
      400
    );
  }
  const record = entry as Record<string, unknown>;
  if (typeof record.serverName !== "string" || record.serverName.length === 0) {
    throw new HarnessError(
      `${path}.serverName must be a non-empty string`,
      "ConfigurationError",
      400
    );
  }
  if (
    record.transport !== "stdio" &&
    record.transport !== "streamable-http"
  ) {
    throw new HarnessError(
      `${path}.transport must be "stdio" or "streamable-http"`,
      "ConfigurationError",
      400
    );
  }
  return { ...record, serverName: record.serverName } as McpServerConfigLike;
}

function normalizeSchema(
  schema: Record<string, unknown> | undefined
): JsonSchema {
  if (
    schema &&
    typeof schema === "object" &&
    !Array.isArray(schema)
  ) {
    return schema;
  }
  return { type: "object", additionalProperties: true };
}

function renderMcpContent(result: McpToolResultLike): string {
  const blocks = Array.isArray(result.content) ? result.content : [];
  const parts: string[] = [];
  for (const block of blocks) {
    if (!block || typeof block !== "object") continue;
    switch (block.type) {
      case "text":
        if (typeof block.text === "string") parts.push(block.text);
        break;
      case "resource_link":
        parts.push(
          `Resource link: ${String(block.name ?? "")} (${String(
            block.uri ?? ""
          )})`
        );
        break;
      case "image":
        parts.push(`[image: ${String(block.mimeType ?? "unknown")}]`);
        break;
      case "audio":
        parts.push(`[audio: ${String(block.mimeType ?? "unknown")}]`);
        break;
      case "resource":
        parts.push("[embedded resource]");
        break;
      default:
        parts.push(`[${String(block.type)}]`);
    }
  }
  if (parts.length === 0) {
    if (result.structuredContent !== undefined) {
      return JSON.stringify(result.structuredContent);
    }
    return "(no content)";
  }
  return parts.join("\n");
}
