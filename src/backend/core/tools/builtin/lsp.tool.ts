import { HarnessError } from "../../../../shared/errors";
import { childEnvironment, isolatedEnvironment } from "../childEnvironment";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../Tool";
import type { ToolRegistry } from "../ToolRegistry";

export type LspOperation =
  | "goToDefinition"
  | "findReferences"
  | "goToImplementation"
  | "hover";

export interface LspPositionLike {
  line: number;
  character: number;
}

export interface LspRangeLike {
  start: LspPositionLike;
  end: LspPositionLike;
}

export interface LspLocationLike {
  uri: string;
  range: LspRangeLike;
}

export interface LspHoverLike {
  contents: string;
  range?: LspRangeLike;
}

export type LspQueryResultLike =
  | {
      kind: "locations";
      locations: readonly LspLocationLike[];
      resolvedWorkspaceUri: string;
    }
  | { kind: "hover"; hover: LspHoverLike | null };

export interface LspQueryRequestLike {
  operation: LspOperation;
  filePath: string;
  position: LspPositionLike;
  workspaceRoot: string;
}

export interface LspProviderQueryLike extends LspQueryRequestLike {
  languageId: string;
}

export interface LspProviderLike {
  id: string;
  extensionToLanguage: Readonly<Record<string, string>>;
  query(
    request: LspProviderQueryLike,
    signal?: AbortSignal
  ): Promise<LspQueryResultLike>;
  dispose?(): Promise<void>;
}

export interface LspServiceLike {
  registerProvider(provider: LspProviderLike): () => void;
  query(
    request: LspQueryRequestLike,
    signal?: AbortSignal
  ): Promise<LspQueryResultLike>;
  dispose?(): Promise<void>;
}

export interface LspServerConfigLike {
  transport: "stdio";
  serverName: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
  extensionToLanguage: Record<string, string>;
  [key: string]: unknown;
}

export interface LspModuleLike {
  LspService: new () => LspServiceLike;
  LspStdioProvider: new (config: LspServerConfigLike) => LspProviderLike;
}

export type LspModuleLoader = () => Promise<LspModuleLike>;

export const LSP_OPERATIONS: readonly LspOperation[] = [
  "goToDefinition",
  "findReferences",
  "goToImplementation",
  "hover",
];

export const DEFAULT_MAX_LOCATIONS = 100;
export const DEFAULT_MAX_RESULT_CHARS = 16_000;

const LSP_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["operation", "file_path", "line", "character"],
  properties: {
    operation: {
      type: "string",
      enum: [...LSP_OPERATIONS],
      description:
        "goToDefinition, findReferences, goToImplementation, or hover.",
    },
    file_path: {
      type: "string",
      description:
        "The source file to query, relative to the workspace or absolute.",
    },
    line: {
      type: "number",
      description: "One-based line of the cursor.",
    },
    character: {
      type: "number",
      description: "One-based UTF-16 column of the cursor.",
    },
  },
};

export interface LspToolConfig {
  maxLocations?: number;
  maxResultChars?: number;
}

export interface LspToolInput {
  operation: LspOperation;
  filePath: string;
  position: LspPositionLike;
}

export async function loadPackagedLspModule(): Promise<LspModuleLike> {
  const specifier: string = "@decaf-ts/integrations";
  let module: Record<string, unknown>;
  try {
    module = (await import(specifier)) as Record<string, unknown>;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HarnessError(
      `failed to load the packaged LSP service from ${specifier}: ${detail}`,
      "LspRegistryUnavailableError",
      500
    );
  }
  const Service = module.LspService;
  const Provider = module.LspStdioProvider;
  if (typeof Service !== "function") {
    throw new HarnessError(
      `${specifier} does not export the LSP service (LspService)`,
      "LspRegistryUnavailableError",
      500
    );
  }
  if (typeof Provider !== "function") {
    throw new HarnessError(
      `${specifier} does not export the LSP stdio provider (LspStdioProvider)`,
      "LspRegistryUnavailableError",
      500
    );
  }
  return {
    LspService: Service as LspModuleLike["LspService"],
    LspStdioProvider: Provider as LspModuleLike["LspStdioProvider"],
  };
}

function isOperation(value: string): value is LspOperation {
  return (LSP_OPERATIONS as readonly string[]).includes(value);
}

function oneBased(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new HarnessError(
      `lsp ${name} must be a positive integer (one-based)`,
      "InvalidToolArguments",
      400
    );
  }
  return value;
}

export function parseLspArgs(
  args: Record<string, any>
): LspToolInput {
  const operation =
    typeof args.operation === "string" ? args.operation : "";
  if (!isOperation(operation)) {
    throw new HarnessError(
      `lsp operation must be one of ${LSP_OPERATIONS.join(", ")}`,
      "InvalidToolArguments",
      400
    );
  }
  const filePath =
    typeof args.file_path === "string"
      ? args.file_path
      : typeof args.filePath === "string"
        ? args.filePath
        : "";
  if (filePath.trim().length === 0) {
    throw new HarnessError(
      "lsp file_path must be a non-empty string",
      "InvalidToolArguments",
      400
    );
  }
  const line = oneBased(args.line, "line");
  const character = oneBased(args.character, "character");
  return {
    operation,
    filePath,
    position: { line: line - 1, character: character - 1 },
  };
}

function boundResult(
  text: string,
  maxChars: number,
  label: string
): string {
  if (text.length <= maxChars) return text;
  const notice = `\n… ${label} truncated (limit ${maxChars} characters).`;
  if (notice.length >= maxChars) return notice.slice(0, maxChars);
  return `${text.slice(0, maxChars - notice.length)}${notice}`;
}

export function renderUri(uri: string, workspaceUri: string): string {
  if (!uri.startsWith("file:")) return uri;
  try {
    const target = new URL(uri);
    const workspace = new URL(workspaceUri);
    if (workspace.protocol !== "file:") return uri;
    const targetPath = decodeURIComponent(target.pathname);
    const workspacePath = decodeURIComponent(workspace.pathname).replace(
      /\/$/,
      ""
    );
    if (targetPath === workspacePath) return ".";
    if (targetPath.startsWith(`${workspacePath}/`)) {
      return targetPath.slice(workspacePath.length + 1);
    }
    return targetPath;
  } catch {
    return uri;
  }
}

export function formatLocations(
  locations: readonly LspLocationLike[],
  workspaceUri: string,
  maxLocations: number,
  maxResultChars: number
): string {
  if (locations.length === 0) {
    return boundResult("No results.", maxResultChars, "locations");
  }
  const shown = locations.slice(0, maxLocations);
  const omitted = locations.length - shown.length;
  const lines = shown.map(
    (location) =>
      `${renderUri(location.uri, workspaceUri)}:${
        location.range.start.line + 1
      }:${location.range.start.character + 1}`
  );
  if (omitted > 0) {
    lines.push(
      `… ${omitted} more location${
        omitted === 1 ? "" : "s"
      } omitted (limit ${maxLocations}).`
    );
  }
  return boundResult(lines.join("\n"), maxResultChars, "locations");
}

export function formatHover(
  hover: LspHoverLike | null,
  maxResultChars: number
): string {
  const text =
    hover === null ? "No hover information." : hover.contents;
  return boundResult(text, maxResultChars, "hover");
}

export class LspTool extends Tool {
  readonly name = "lsp";

  readonly description =
    "Query a language server for precise code navigation. operation is one of goToDefinition, findReferences, goToImplementation, hover. line and character are one-based UTF-16 cursor coordinates. findReferences includes the declaration.";

  readonly parameters = LSP_PARAMETERS;

  private readonly maxLocations: number;
  private readonly maxResultChars: number;

  constructor(
    private readonly service: () => Promise<LspServiceLike>,
    config: LspToolConfig = {}
  ) {
    super();
    this.maxLocations = config.maxLocations ?? DEFAULT_MAX_LOCATIONS;
    this.maxResultChars = config.maxResultChars ?? DEFAULT_MAX_RESULT_CHARS;
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const input = parseLspArgs(args);
    context?.signal?.throwIfAborted?.();
    const service = await this.service();
    const result = await service.query(
      {
        operation: input.operation,
        filePath: input.filePath,
        position: input.position,
        workspaceRoot: context.workspaceRoot,
      },
      context.signal
    );
    if (result.kind === "locations") {
      return {
        content: formatLocations(
          result.locations,
          result.resolvedWorkspaceUri,
          this.maxLocations,
          this.maxResultChars
        ),
        meta: {
          operation: input.operation,
          filePath: input.filePath,
          position: input.position,
          count: result.locations.length,
        },
      };
    }
    if (result.kind === "hover") {
      return {
        content: formatHover(result.hover, this.maxResultChars),
        meta: {
          operation: input.operation,
          filePath: input.filePath,
          position: input.position,
          found: result.hover !== null,
        },
      };
    }
    throw new HarnessError(
      `lsp returned an unknown result kind`,
      "LspResultError",
      500
    );
  }
}

export interface LspBundleOptions {
  configs?: LspServerConfigLike[];
  loader?: LspModuleLoader;
  env?: NodeJS.ProcessEnv;
  onError?: (error: unknown) => void;
  maxLocations?: number;
  maxResultChars?: number;
}

export function parseLspServerConfigs(
  env: NodeJS.ProcessEnv = process.env
): LspServerConfigLike[] {
  const raw = env.HARNESS__LSP__SERVERS;
  if (raw === undefined || raw.trim().length === 0) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HarnessError(
      "HARNESS__LSP__SERVERS must be valid JSON",
      "ConfigurationError",
      400
    );
  }
  if (Array.isArray(parsed)) {
    return parsed.map((entry, index) =>
      assertLspConfig(entry, `HARNESS__LSP__SERVERS[${index}]`)
    );
  }
  if (parsed && typeof parsed === "object") {
    return Object.entries(parsed as Record<string, unknown>).map(
      ([name, entry]) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          throw new HarnessError(
            `HARNESS__LSP__SERVERS.${name} must be an object`,
            "ConfigurationError",
            400
          );
        }
        return assertLspConfig(
          { serverName: name, ...(entry as Record<string, unknown>) },
          `HARNESS__LSP__SERVERS.${name}`
        );
      }
    );
  }
  throw new HarnessError(
    "HARNESS__LSP__SERVERS must be a JSON array or object",
    "ConfigurationError",
    400
  );
}

function assertLspConfig(
  entry: unknown,
  path: string
): LspServerConfigLike {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new HarnessError(
      `${path} must be an LSP server config object`,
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
  const transport = record.transport ?? "stdio";
  if (transport !== "stdio") {
    throw new HarnessError(
      `${path}.transport must be "stdio"`,
      "ConfigurationError",
      400
    );
  }
  if (typeof record.command !== "string" || record.command.length === 0) {
    throw new HarnessError(
      `${path}.command must be a non-empty string`,
      "ConfigurationError",
      400
    );
  }
  const extensions = record.extensionToLanguage;
  if (!extensions || typeof extensions !== "object" || Array.isArray(extensions)) {
    throw new HarnessError(
      `${path}.extensionToLanguage must be an object`,
      "ConfigurationError",
      400
    );
  }
  return {
    ...record,
    transport: "stdio",
    serverName: record.serverName,
    command: record.command,
    extensionToLanguage: extensions as Record<string, string>,
  } as LspServerConfigLike;
}

export function registerLspBundle(
  tools: ToolRegistry,
  options: LspBundleOptions = {}
): {
  dispose: () => Promise<void>;
  ready: Promise<void>;
  lastError: () => unknown;
} {
  let disposed = false;
  let failure: unknown;
  const localDisposers: Array<() => void | Promise<void>> = [];
  const ready = (async () => {
    const configs =
      options.configs ?? parseLspServerConfigs(options.env ?? process.env);
    if (configs.length === 0) return;
    const module = await (options.loader ?? loadPackagedLspModule)();
    const service = new module.LspService();
    const releases: Array<() => void> = [];
    try {
      for (const config of configs) {
        const isolatedConfig = {
          ...config,
          env: isolatedEnvironment(
            childEnvironment((config.env ?? {}) as NodeJS.ProcessEnv)
          ) as Record<string, string>,
        };
        const provider = new module.LspStdioProvider(isolatedConfig);
        releases.push(service.registerProvider(provider));
      }
    } catch (error: unknown) {
      if (typeof service.dispose === "function") await service.dispose();
      for (const release of releases.reverse()) release();
      throw error;
    }
    if (disposed) {
      if (typeof service.dispose === "function") await service.dispose();
      for (const release of releases.reverse()) release();
      return;
    }
    const tool = new LspTool(async () => service, {
      maxLocations: options.maxLocations,
      maxResultChars: options.maxResultChars,
    });
    const disposeTool = tools.register(tool);
    localDisposers.push(async () => {
      disposeTool();
      if (typeof service.dispose === "function") await service.dispose();
      for (const release of releases.reverse()) release();
    });
  })();
  ready.catch((error: unknown) => {
    failure = error;
    if (options.onError) options.onError(error);
  });
  return {
    dispose: async () => {
      disposed = true;
      const pending: Array<Promise<void>> = [];
      while (localDisposers.length > 0) {
        const next = localDisposers.pop();
        if (next) {
          const result = next();
          if (result) pending.push(result);
        }
      }
      await Promise.allSettled(pending);
    },
    ready,
    lastError: () => failure,
  };
}
