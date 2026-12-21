import "reflect-metadata";
import type { NestExpressApplication } from "@nestjs/platform-express";
import "../core/events/EventBus";
import "../core/registry/HarnessRegistry";
import "../core/session/SessionLogService";
import "../core/session/graphInvolvement";
import "../core/interaction/InteractionService";
import "../core/interaction/PermissionPresetService";
import "../core/prompt/SystemPromptService";
import "../core/skills/SkillRegistryService";
import "../core/skills/SkillFsProvider";
import "../core/skills/SkillCatalogPublisher";
import "../core/agent/AgentLoopService";
import "../core/llm/LlmSelector";
import "../core/llm/DeepSeekLlmService";
import "../core/llm/MockLlmService";
import "../core/tools/ToolRegistry";
import "../core/tools/builtin/index";
import "../core/ai/routing/LlmRoutingService";
import "../core/board/BoardService";
import "../core/board/BoardSourceRegistry";
import "../core/cost/CostService";
import "../core/eval/EvalService";
import "../core/project/ProjectService";
import "../core/scoping/CredentialBindingService";
import "../core/scoping/IntegrationBindingService";
import "../core/scoping/EffectiveBindingResolver";
import "../core/scoping/ScopedCredentialResolver";
import "../core/credentials/secretStore";
import "../core/studio/AgentProfileService";
import "../core/hierarchy/AgentHierarchyService";
import "../core/agentic/AgenticRunService";
import "../core/task/TaskService";
import "../core/workflow/WorkflowService";
import "../core/workspace/WorkspaceDirectoryPicker";
import "../core/workspace/WorkspaceFiles";
import "../core/workspace/WorkspaceRegistry";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  parse as parsePath,
  relative,
  sep,
} from "node:path";
import { lstatSync, realpathSync } from "node:fs";
import { readdir, readFile, rm, stat } from "node:fs/promises";
import { resolve as resolvePath } from "node:path";
import { homedir } from "node:os";
import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { INestApplication } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { NestFactory } from "@nestjs/core";
import {
  Repository,
  Service,
  type Adapter,
} from "@decaf-ts/core";
import { HarnessFilesystemAdapter } from "../core/persistence/HarnessFilesystemAdapter";
import { RamAdapter } from "@decaf-ts/core/ram";
import {
  DecafCoreModule,
  type DecafModuleOptions,
} from "@decaf-ts/for-nest";
import { Logging } from "@decaf-ts/logging";
import { AgentLoopService } from "../core/agent/AgentLoopService";
import { Context } from "@decaf-ts/core";
import { EventBus } from "../core/events/EventBus";
import { HarnessError, asHarnessError } from "../shared/errors";
import { LlmSelector } from "../core/llm/LlmSelector";
import { setDefaultLlmCredentialResolver } from "../core/credentials";
import {
  HarnessCredentialStore,
  HarnessSecretStore,
} from "../core/credentials/secretStore";
import { EffectiveBindingResolver } from "../core/scoping/EffectiveBindingResolver";
import {
  perRequestScopedCredentialResolver,
  scopedCredentialResolver,
} from "../core/scoping/ScopedCredentialResolver";
import { DEFAULT_ORGANIZATION_ID } from "../core/scoping/models";
import { SystemPromptService } from "../core/prompt/SystemPromptService";
import { HarnessRegistry } from "../core/registry/HarnessRegistry";
import {
  SessionLogService,
  type SessionLogAdapterKind,
} from "../core/session/SessionLogService";
import { SkillRegistryService } from "../core/skills/SkillRegistryService";
import { SkillCatalogPublisher } from "../core/skills/SkillCatalogPublisher";
import { ToolRegistry } from "../core/tools/ToolRegistry";
import {
  PluginLoaderService,
  registerAdapterModel,
} from "../plugins/PluginLoaderService";
import {
  PluginHttpRegistry,
  type PluginHttpAuth,
} from "../plugins/PluginHttpRegistry";
import { ContributionRegistry } from "../plugins/contributions/ContributionRegistry";
import {
  BUILTIN_PROFILES,
  includesWebSurface,
  resolveBundle,
  resolveProfile,
} from "../plugins/builtin/index";
import type {
  BundleContext,
  HarnessBundle,
  HarnessProfile,
  InstalledPlugin,
} from "../plugins/types";
import {
  applyHarnessPatch,
  applyPatchPromptSections,
  patchSetPluginEnabled,
  readHarnessPatch,
  updateHarnessPatch,
  type HarnessPatch,
} from "./patch";
import { resolveHostConfig } from "./host/config";
import {
  AgentDefaultModelRegistry,
  type AgentDefaultModelConfig,
} from "../core/agent/agent-default-model";
import { SseBridgeService } from "./events/sse";
import { HarnessExceptionFilter } from "./exception-filter";
import {
  HARNESS_SERVER_MODELS,
  createHarnessServerModule,
} from "./module";
import { SettingsService } from "./services/SettingsService";
import {
  DEFAULT_ENABLED_PLUGINS,
  env,
  envStringArray,
  harnessHomePath,
  resolveEnabledPlugins,
  resolvePersistenceRoot,
  type HarnessPersistenceAdapter,
} from "../core/config";

/**
 * @description Optional bootstrap overrides
 * @summary Environment values remain authoritative; these options are for
 * embedding and tests that need different ports, adapters, or plugin roots
 * without mutating the process environment.
 * @interface HarnessBootstrapOptions
 * @property {Array} [commandLine] - application arguments handed to the harness.
 * @category Server
 */
export interface HarnessBootstrapOptions {
  port?: number;
  host?: string;
  profile?: string;
  workspaceRoot?: string;
  persistence?: {
    adapter?: HarnessPersistenceAdapter;
    root?: string;
    alias?: string;
    watch?: boolean;
  };
  pluginRoots?: string[];
  /** Compiled-source roots whose children are built plugin packages. */
  pluginSourceRoots?: string[];
  /** Plugin loading strategy: `source`, `npm`, or `auto` (default). */
  pluginLoadingMode?: "source" | "npm" | "auto";
  pluginDirs?: string[];
  enabledPlugins?: string[];
  disabledPlugins?: string[];
  patchPath?: string | false;
  /**
   * Delete the persistence root before boot, only when this option is
   * explicitly set; `HARNESS__RESET_DATA` alone never triggers a reset. The
   * target must resolve, through `realpath` (using the nearest existing
   * ancestor for a path that does not exist yet), inside a valid allowed root
   * derived from `HARNESS__HOME` or `<cwd>/.harness`. Allowed-root candidates
   * are validated symlink-free across their entire path and dropped when they
   * are `/`, home or an ancestor of home, cwd or an ancestor of cwd, or
   * shallow; the guard fails closed when no valid allowed root remains. `/`,
   * the home directory or an ancestor of it, the working directory or an
   * ancestor of it, shallow paths, and symlinked targets are refused; only real
   * resolved paths are compared, and the resolved path is what gets removed.
   * Ignored for the RAM adapter.
   */
  resetData?: boolean;
  controllerExposure?: Record<string, boolean | string[]>;
  // Application arguments handed to the harness. The launcher parses only its
  // own harness flags and every unrecognized argument is left untouched in the
  // result so the app owns its own flag family.
  commandLine?: readonly string[];
  /**
   * Explicit agent default model. Wins over the command line, environment, and
   * the patch overlay; an invalid provider/model fails boot.
   */
  agentDefaultModel?: AgentDefaultModelConfig;
}

/**
 * @description Normalized boot configuration after precedence resolution
 * @summary Precedence is explicit `HarnessBootstrapOptions` > command line >
 * environment > built-in defaults. The patch overlay applies later for
 * settings and plugin toggles, and supplies an agent default model only when no
 * explicit or command-line selection exists.
 * @interface ResolvedHarnessBootConfig
 * @category Server
 */
export interface ResolvedHarnessBootConfig {
  profile: string;
  port: number;
  host: string;
  persistence: {
    adapter: HarnessPersistenceAdapter;
    root: string;
    alias: string;
    watch: boolean;
  };
  pluginRoots?: string[];
  pluginSourceRoots?: string[];
  pluginLoadingMode: "source" | "npm" | "auto";
  enabledPlugins: string[];
  disabledPlugins: string[];
  patchPath?: string | false;
  /**
   * Whether the explicit reset option or flag deletes the persistence root
   * before boot; `HARNESS__RESET_DATA` alone never enables it. The destructive
   * delete uses the same symlink-free allow-root guard as the option: the
   * target and allowed-root candidates are resolved and validated before any
   * delete, the guard fails closed when no valid allowed root remains, and the
   * resolved path is removed.
   */
  resetData: boolean;
  agentDefaultModel?: AgentDefaultModelConfig;
  /** Arguments the harness did not recognize, handed to the application. */
  rest: string[];
}

/**
 * @description Harness-owned command-line options
 * @summary Only these flags are consumed by the harness. Everything else is
 * passed through in `rest` so a future CLI or application can parse its own
 * arguments without colliding with harness boot.
 * @interface HarnessCommandLineOptions
 * @category Server
 */
export interface HarnessCommandLineOptions {
  profile?: string;
  port?: number;
  host?: string;
  patchPath?: string | false;
  pluginRoots?: string[];
  enabledPlugins?: string[];
  disabledPlugins?: string[];
  persistence?: {
    adapter?: HarnessPersistenceAdapter;
    root?: string;
  };
  workspaceRoot?: string;
  /**
   * Set only by the explicit `--reset-data`/`--clean-data` flag;
   * `HARNESS__RESET_DATA` alone does not trigger a reset. The reset target is
   * validated through `realpath` against symlink-free allowed-root candidates
   * derived from the resolved harness home and `<cwd>/.harness`; `/`, home or
   * an ancestor of home, cwd or an ancestor of cwd, shallow paths, and
   * symlinked targets are refused, and the guard fails closed when no valid
   * allowed root remains.
   */
  resetData?: boolean;
  agentDefaultModel?: {
    provider?: string;
    model?: string;
  };
}

/**
 * @description Result of parsing one harness command line
 * @interface HarnessCommandLineResult
 * @category Server
 */
export interface HarnessCommandLineResult {
  options: HarnessCommandLineOptions;
  rest: string[];
  help: boolean;
}

const HARNESS_FLAG_PREFIXES = ["--harness-", "--decaf-harness-"];

function commandLineError(message: string): HarnessError {
  return new HarnessError(message, "ConfigurationError", 400);
}

function takeValue(
  args: readonly string[],
  index: number,
  flag: string
): { value: string; next: number } {
  const arg = args[index];
  const equals = arg.indexOf("=");
  if (equals >= 0) {
    const value = arg.slice(equals + 1).trim();
    if (!value) {
      throw commandLineError(`The ${flag} flag requires a value`);
    }
    return { value, next: index + 1 };
  }
  const value = args[index + 1];
  if (value === undefined || value.startsWith("-")) {
    throw commandLineError(`The ${flag} flag requires a value`);
  }
  return { value: value.trim(), next: index + 2 };
}

function assignList(target: string[], value: string): void {
  for (const entry of value.split(",")) {
    const name = entry.trim();
    if (name && !target.includes(name)) target.push(name);
  }
}

/**
 * @description Parse the harness-owned portion of a command line
 * @summary Recognizes the explicit harness flag family and returns every other
 * argument in `rest` unchanged. A malformed value or an unknown
 * `--harness-*` / `--decaf-harness-*` flag is a `ConfigurationError` rather
 * than being silently ignored.
 * @param {string[]} argv - the arguments to parse.
 * @return {HarnessCommandLineResult} parsed options, pass-through args, and help.
 * @function parseHarnessCommandLine
 * @category Server
 */
export function parseHarnessCommandLine(
  argv: readonly string[]
): HarnessCommandLineResult {
  const options: HarnessCommandLineOptions = {};
  const rest: string[] = [];
  let help = false;
  let index = 0;
  while (index < argv.length) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      help = true;
      index += 1;
      continue;
    }
    const flag = arg.split("=", 1)[0];
    switch (flag) {
      case "--profile": {
        const taken = takeValue(argv, index, flag);
        options.profile = taken.value;
        index = taken.next;
        break;
      }
      case "--port": {
        const taken = takeValue(argv, index, flag);
        const port = Number(taken.value);
        if (!Number.isInteger(port)) {
          throw commandLineError(
            `The --port flag expects an integer, received "${taken.value}"`
          );
        }
        options.port = port;
        index = taken.next;
        break;
      }
      case "--host": {
        const taken = takeValue(argv, index, flag);
        options.host = taken.value;
        index = taken.next;
        break;
      }
      case "--patch": {
        const taken = takeValue(argv, index, flag);
        options.patchPath = taken.value;
        index = taken.next;
        break;
      }
      case "--no-patch":
        options.patchPath = false;
        index += 1;
        break;
      case "--plugin-root": {
        const taken = takeValue(argv, index, flag);
        (options.pluginRoots ??= []).push(...taken.value.split(",").map((entry) => entry.trim()).filter(Boolean));
        index = taken.next;
        break;
      }
      case "--enable-plugin":
      case "--enable": {
        const taken = takeValue(argv, index, flag);
        assignList((options.enabledPlugins ??= []), taken.value);
        index = taken.next;
        break;
      }
      case "--disable-plugin":
      case "--disable": {
        const taken = takeValue(argv, index, flag);
        assignList((options.disabledPlugins ??= []), taken.value);
        index = taken.next;
        break;
      }
      case "--persistence-adapter": {
        const taken = takeValue(argv, index, flag);
        if (taken.value !== "fs" && taken.value !== "ram") {
          throw commandLineError(
            `The --persistence-adapter flag expects fs or ram, received "${taken.value}"`
          );
        }
        options.persistence = {
          ...options.persistence,
          adapter: taken.value,
        };
        index = taken.next;
        break;
      }
      case "--persistence-root": {
        const taken = takeValue(argv, index, flag);
        options.persistence = {
          ...options.persistence,
          root: taken.value,
        };
        index = taken.next;
        break;
      }
      case "--workspace-root": {
        const taken = takeValue(argv, index, flag);
        options.workspaceRoot = taken.value;
        index = taken.next;
        break;
      }
      case "--reset-data":
      case "--clean-data":
        options.resetData = true;
        index += 1;
        break;
      case "--agent-default-provider":
      case "--default-provider": {
        const taken = takeValue(argv, index, flag);
        options.agentDefaultModel = {
          ...options.agentDefaultModel,
          provider: taken.value,
        };
        index = taken.next;
        break;
      }
      case "--agent-default-model":
      case "--default-model": {
        const taken = takeValue(argv, index, flag);
        options.agentDefaultModel = {
          ...options.agentDefaultModel,
          model: taken.value,
        };
        index = taken.next;
        break;
      }
      default: {
        if (
          HARNESS_FLAG_PREFIXES.some((prefix) => arg.startsWith(prefix))
        ) {
          throw commandLineError(`Unknown harness flag "${arg}"`);
        }
        rest.push(arg);
        index += 1;
      }
    }
  }
  return { options, rest, help };
}

/**
 * @description The harness command-line help text
 * @return {string} usage text naming every recognized flag.
 * @function formatHarnessCommandLineHelp
 * @category Server
 */
export function formatHarnessCommandLineHelp(): string {
  return [
    "Usage: harness [options] [arguments...]",
    "",
    "Harness boot options:",
    "  --profile <name>               base | web",
    "  --port <number>                listening port",
    "  --host <host>                  listening host",
    "  --patch <path>                 patch overlay path",
    "  --no-patch                     disable the patch overlay",
    "  --plugin-root <dir>            add a plugin discovery root",
    "  --enable-plugin <name>         allowlist a plugin at boot",
    "  --disable-plugin <name>        disable a plugin at boot",
    "  --persistence-adapter <fs|ram> persistence adapter",
    "  --persistence-root <dir>       persistence root",
    "  --workspace-root <dir>         workspace root",
    "  --reset-data                   delete the persistence root before boot",
    "                                 (only this flag/option resets; the target",
    "                                 must resolve under the harness home or",
    "                                 <cwd>/.harness; symlinked targets and",
    "                                 symlinked ancestors escaping the allowed",
    "                                 roots are refused)",
    "  --agent-default-provider <id>  default model provider",
    "  --agent-default-model <id>     default model id",
    "  -h, --help                     show this help",
    "",
    "Unrecognized arguments are handed to the application unchanged.",
  ].join("\n");
}

/**
 * @description A booted harness server
 * @interface HarnessServer
 * @category Server
 */
export interface HarnessServer {
  app: INestApplication;
  adapter: Adapter<any, any, any, any>;
  sessions: SessionLogService;
  settings: SettingsService;
  loader: PluginLoaderService;
  contributions: ContributionRegistry;
  sse: SseBridgeService;
  profile: HarnessProfile;
  port: number;
  host: string;
  /** The normalized boot configuration used to start the server. */
  config: ResolvedHarnessBootConfig;
  /** Agent default-model registry, including patch-supplied overrides. */
  defaultModel: AgentDefaultModelRegistry;
  listen(): Promise<HarnessServer>;
  close(): Promise<void>;
}

interface ParsedHostHeader {
  hostname: string;
  port?: string;
}

function parseHostHeader(raw: string): ParsedHostHeader | undefined {
  const value = raw.trim().toLowerCase();
  if (!value) return undefined;
  if (value.startsWith("[")) {
    const close = value.indexOf("]");
    if (close < 0) return undefined;
    const hostname = value.slice(1, close);
    const rest = value.slice(close + 1);
    if (!hostname) return undefined;
    if (rest === "") return { hostname };
    if (!rest.startsWith(":")) return undefined;
    const port = rest.slice(1);
    return port ? { hostname, port } : undefined;
  }
  const first = value.indexOf(":");
  if (first < 0) return { hostname: value };
  if (first !== value.lastIndexOf(":")) return { hostname: value };
  const hostname = value.slice(0, first);
  const port = value.slice(first + 1);
  if (!hostname || !port) return undefined;
  return { hostname, port };
}

function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === "127.0.0.1" ||
    hostname === "localhost" ||
    hostname === "::1" ||
    hostname === "0:0:0:0:0:0:0:1"
  );
}

function isWildcardBind(host: string): boolean {
  return host === "" || host === "0.0.0.0" || host === "::" || host === "[::]";
}

/**
 * @description Whether a socket address is a loopback address
 * @summary Accepts the IPv4 loopback range (`127.0.0.0/8`), the IPv6 loopback
 * (`::1`), and the IPv4-mapped loopback form (`::ffff:127.0.0.1`). Used by
 * {@link createHostGuard} so a `localhost` Host header is only trusted when the
 * request actually arrived over the loopback interface, not merely because the
 * header says so.
 * @param {string} [address] - the `remoteAddress` reported by the socket.
 * @return {boolean} true when the address is loopback.
 * @function isLoopbackAddress
 * @category Server
 */
export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.toLowerCase();
  return (
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1" ||
    normalized === "::ffff:127.0.0.1" ||
    normalized.startsWith("127.")
  );
}

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function forbidden(res: ServerResponse, message: string): void {
  const body = JSON.stringify({
    statusCode: 403,
    message,
    error: "Forbidden",
  });
  res.statusCode = 403;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("content-length", Buffer.byteLength(body, "utf8"));
  res.end(body);
}

function unsupportedMediaType(res: ServerResponse, message: string): void {
  const body = JSON.stringify({
    statusCode: 415,
    message,
    error: "Unsupported Media Type",
  });
  res.statusCode = 415;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("content-length", Buffer.byteLength(body, "utf8"));
  res.end(body);
}

function normalizeOrigin(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    if (url.username || url.password) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

function bareHostname(hostname: string): string {
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    return hostname.slice(1, -1);
  }
  return hostname;
}

function originAllowed(
  origin: string,
  hostHeader: string,
  configuredHost: string,
  allowConfigured: boolean,
  allowlist: ReadonlySet<string>
): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (allowlist.has(normalized)) return true;
  if (hostHeader.includes(",")) return false;
  const candidates = new Set<string>();
  for (const scheme of ["http", "https"]) {
    const candidate = normalizeOrigin(`${scheme}://${hostHeader}`);
    if (candidate) candidates.add(candidate);
  }
  if (!candidates.has(normalized)) return false;
  const hostname = bareHostname(new URL(normalized).hostname).toLowerCase();
  return (
    isLoopbackHostname(hostname) ||
    (allowConfigured && hostname === configuredHost)
  );
}

function isJsonContentType(value: string): boolean {
  const mediaType = value.split(";", 1)[0].trim().toLowerCase();
  return mediaType === "application/json" || mediaType.endsWith("+json");
}

/**
 * @description Host/Origin/content-type mediation for REST requests
 * @summary Rejects a request whose `Host` header does not match the port the
 * socket is listening on. A loopback `Host` (`localhost`, `127.0.0.1`, `::1`)
 * is accepted only when the peer address is itself loopback, which closes the
 * DNS-rebinding gap where a remote client sends `Host: localhost`. Otherwise
 * the hostname must equal the configured host or the server's own local
 * interface address, so a configured bind and a non-wildcard local address are
 * accepted. Mutating methods additionally require an allowlisted/loopback
 * `Origin` and an `application/json` content type.
 * @param {string} configuredHost - the bound host.
 * @param {string[]} [corsOrigins] - normalized allowed origins.
 * @return {function} the connect-style middleware.
 * @function createHostGuard
 * @category Server
 */
export function createHostGuard(
  configuredHost: string,
  corsOrigins: readonly string[] = []
): (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void {
  const configured = configuredHost.trim().toLowerCase();
  const allowConfigured = configured.length > 0 && !isWildcardBind(configured);
  const allowlist = new Set<string>();
  for (const entry of corsOrigins) {
    const normalized = normalizeOrigin(entry);
    if (normalized) allowlist.add(normalized);
  }
  return (req, res, next) => {
    const raw = req.headers.host;
    if (typeof raw !== "string" || raw.length === 0) {
      forbidden(res, "Forbidden Host header");
      return;
    }
    const parsed = parseHostHeader(raw);
    const localPort = req.socket.localPort;
    if (!parsed) {
      forbidden(res, "Forbidden Host header");
      return;
    }
    const portMatches =
      parsed.port !== undefined
        ? Number(parsed.port) === localPort
        : localPort === 80;
    const remoteAddress = req.socket.remoteAddress;
    const localAddress = bareHostname(req.socket.localAddress ?? "").toLowerCase();
    const loopbackHostname = isLoopbackHostname(parsed.hostname);
    const hostAllowed = loopbackHostname
      ? isLoopbackAddress(remoteAddress)
      : (allowConfigured && parsed.hostname === configured) ||
        (localAddress.length > 0 && parsed.hostname === localAddress);
    if (!portMatches || !hostAllowed) {
      forbidden(res, "Forbidden Host header");
      return;
    }
    const method = (req.method ?? "").toUpperCase();
    if (WRITE_METHODS.has(method)) {
      const origin = req.headers.origin;
      if (
        typeof origin === "string" &&
        origin.length > 0 &&
        !originAllowed(origin, raw, configured, allowConfigured, allowlist)
      ) {
        forbidden(res, "Forbidden Origin header");
        return;
      }
      const contentType = req.headers["content-type"];
      if (typeof contentType === "string" && contentType.trim().length > 0) {
        if (!isJsonContentType(contentType)) {
          unsupportedMediaType(
            res,
            "Mutating requests require an application/json content type"
          );
          return;
        }
      }
    }
    next();
  };
}

function badRequest(res: ServerResponse, message: string): void {
  const body = JSON.stringify({
    statusCode: 400,
    message,
    error: "Bad Request",
  });
  res.statusCode = 400;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("content-length", Buffer.byteLength(body, "utf8"));
  res.end(body);
}

function unauthorized(res: ServerResponse, message: string): void {
  const body = JSON.stringify({
    statusCode: 401,
    message,
    error: "Unauthorized",
  });
  res.statusCode = 401;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("content-length", Buffer.byteLength(body, "utf8"));
  res.end(body);
}

/**
 * @description Canonicalize a request URL for stream-route matching
 * @summary Drops the query string, lowercases the path, and strips trailing
 * slashes so route checks compare a single canonical form. The security
 * behavior depends on this normalization: it makes the stream guard fire on
 * case-insensitive (`/SSE/Events/Stream`) and trailing-slash
 * (`/events/stream/`) spellings instead of letting those variants slip past
 * the guard to the underlying controller. A missing or empty URL canonicalizes
 * to `""`, which matches no stream route. When the URL has no query string the
 * whole value is the path; only the first `?` and everything after it is
 * removed.
 * @param {string} [rawUrl] - the raw `req.url` (path plus optional query).
 * @return {string} the lowercase, trailing-slash-stripped path.
 * @function canonicalStreamPath
 * @category Server
 */
function stripDotSegments(path: string): string {
  const stack: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      stack.pop();
      continue;
    }
    stack.push(segment);
  }
  return `/${stack.join("/")}`;
}

function canonicalStreamPath(rawUrl: string | undefined): string {
  return stripDotSegments(
    (rawUrl ?? "").split("?", 1)[0].toLowerCase()
  ).replace(/\/+$/, "");
}

/**
 * @description Whether a request URL targets any live-stream route
 * @summary Matches the canonical path against the whole stream surface:
 * `/events/stream`, the `/sse` root, and every path under `/sse/`
 * (`/sse/events/stream`, plugin-mounted SSE routes, and so on). Matching runs
 * on {@link canonicalStreamPath}, so case-insensitive and trailing-slash route
 * variants are treated as streams and gated by {@link createStreamAuthGuard}.
 * @param {string} [rawUrl] - the raw `req.url`.
 * @return {boolean} true when the request belongs to the stream surface.
 * @function isStreamPath
 * @category Server
 */
function isStreamPath(rawUrl: string | undefined): boolean {
  const path = canonicalStreamPath(rawUrl);
  return path === "/events/stream" || path === "/sse" || path.startsWith("/sse/");
}

function isHostSurfacePath(rawUrl: string | undefined): boolean {
  const path = canonicalStreamPath(rawUrl);
  return path === "/host" || path.startsWith("/host/");
}

/**
 * @description Whether a request reads a public branding image asset
 * @summary `GET /branding/logo` and `GET /branding/favicon` are consumed by
 * `<img src>` and `<link rel="icon">`, which cannot send an Authorization
 * header. Only these two read routes are exempt from the REST auth guard;
 * `PUT` and `DELETE` (and the listing/unknown targets) keep requiring the
 * bearer token, and the host guard still applies.
 * @param {string | undefined} method - the request HTTP method.
 * @param {string | undefined} rawUrl - the raw `req.url`.
 * @return {boolean} true for a `GET` of a branding asset route.
 * @function isBrandingAssetReadPath
 * @category Server
 */
function isBrandingAssetReadPath(
  method: string | undefined,
  rawUrl: string | undefined
): boolean {
  if ((method ?? "").trim().toUpperCase() !== "GET") return false;
  const path = canonicalStreamPath(rawUrl);
  return path === "/branding/logo" || path === "/branding/favicon";
}

/**
 * @description Whether a request URL targets a session-scoped event stream
 * @summary Only `/events/stream` and `/sse/events/stream` carry the
 * `?sessionId=` filter, so only those require a session id once the stream
 * guard has authenticated the request. Matching runs on
 * {@link canonicalStreamPath}, so case-insensitive and trailing-slash variants
 * of these routes are still recognized as event streams; narrower `/sse/*`
 * routes match {@link isStreamPath} but not this predicate.
 * @param {string} [rawUrl] - the raw `req.url`.
 * @return {boolean} true for the event-stream endpoints specifically.
 * @function isEventsStreamPath
 * @category Server
 */
function isEventsStreamPath(rawUrl: string | undefined): boolean {
  const path = canonicalStreamPath(rawUrl);
  return path === "/events/stream" || path === "/sse/events/stream";
}

function hasSessionId(rawUrl: string | undefined): boolean {
  try {
    return Boolean(
      new URL(rawUrl ?? "", "http://localhost").searchParams.get("sessionId")
    );
  } catch {
    return false;
  }
}

function bearerToken(req: IncomingMessage): string | undefined {
  const header = req.headers.authorization;
  if (typeof header !== "string") return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : undefined;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * @description Constant-time comparison for bearer tokens
 * @summary Hashes both inputs to a fixed length before {@link timingSafeEqual}
 * so the comparison neither short-circuits nor leaks the token length.
 * @param {string} provided - the presented token.
 * @param {string} expected - the configured token.
 * @return {boolean} true when the tokens match.
 * @function tokensMatch
 * @category Server
 */
export function tokensMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  return timingSafeEqual(digest(provided), digest(expected));
}

/**
 * @description Auth guard for live event streams
 * @summary Streams are the cross-session data plane, so they are gated
 * independently of REST: when an auth token is configured it is required on
 * `/events/stream` and `/sse/*`; when no token is configured the guard only
 * allows them while the server is bound to loopback, so a non-loopback bind
 * fails closed instead of exposing unauthenticated frames. Stream detection is
 * case-insensitive and trailing-slash tolerant (see {@link isStreamPath} and
 * {@link canonicalStreamPath}), so `/SSE/Events/Stream` and `/events/stream/`
 * are guarded exactly like their canonical spellings; authenticated event
 * streams (`/events/stream`, `/sse/events/stream`) additionally require a
 * `?sessionId=` query parameter. CORS preflight is answered by the CORS
 * middleware, which is registered ahead of this guard (see
 * `bootstrapHarnessServer`).
 * @param {string} configuredHost - the bound host.
 * @param {string} configuredToken - the configured bearer token.
 * @return {function} the connect-style middleware.
 * @function createStreamAuthGuard
 * @category Server
 */
export function createStreamAuthGuard(
  configuredHost: string,
  configuredToken: string
): (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void {
  const host = configuredHost.trim().toLowerCase();
  const token = configuredToken.trim();
  const loopbackBind = isLoopbackHostname(host);
  const required = token.length > 0 || !loopbackBind;
  return (req, res, next) => {
    if (!isStreamPath(req.url)) {
      next();
      return;
    }
    if (!required) {
      next();
      return;
    }
    if (!token || !tokensMatch(bearerToken(req) ?? "", token)) {
      unauthorized(
        res,
        token
          ? "A valid bearer token is required for live event streams"
          : "Live event streams require HARNESS__AUTH__TOKEN when the server is not bound to loopback"
      );
      return;
    }
    if (isEventsStreamPath(req.url) && !hasSessionId(req.url)) {
      badRequest(
        res,
        "A sessionId query parameter is required on authenticated event streams"
      );
      return;
    }
    next();
  };
}

/**
 * @description Auth guard for harness REST routes
 * @summary Complements {@link createStreamAuthGuard}. When an auth token is
 * configured it is required on every REST request; when no token is configured
 * the guard only allows REST while the server is bound to loopback, so a
 * non-loopback bind fails closed instead of exposing REST routes. Requests
 * that belong to the other surfaces are delegated untouched: live event
 * streams (see {@link isStreamPath}) are handled by the stream guard, the
 * `/host` surface keeps its own host auth, and the public image reads
 * `GET /branding/logo` / `GET /branding/favicon` are exempt because `<img>`
 * and `<link rel="icon">` cannot present the bearer token (see
 * {@link isBrandingAssetReadPath}); every other branding request stays
 * authenticated. CORS preflight is answered by the CORS middleware, which is
 * registered ahead of this guard (see `bootstrapHarnessServer`).
 * @param {string} configuredHost - the bound host.
 * @param {string} configuredToken - the configured bearer token.
 * @return {function} the connect-style middleware.
 * @function createRestAuthGuard
 * @category Server
 */
export function createRestAuthGuard(
  configuredHost: string,
  configuredToken: string
): (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void {
  const host = configuredHost.trim().toLowerCase();
  const token = configuredToken.trim();
  const required = token.length > 0 || !isLoopbackHostname(host);
  return (req, res, next) => {
    if (
      isStreamPath(req.url) ||
      isHostSurfacePath(req.url) ||
      isBrandingAssetReadPath(req.method, req.url)
    ) {
      next();
      return;
    }
    if (!required) {
      next();
      return;
    }
    if (!token || !tokensMatch(bearerToken(req) ?? "", token)) {
      unauthorized(
        res,
        token
          ? "A valid bearer token is required for harness REST routes"
          : "Harness REST routes require HARNESS__AUTH__TOKEN when the server is not bound to loopback"
      );
      return;
    }
    next();
  };
}

function firstDefined<T>(...values: Array<T | undefined>): T | undefined {
  for (const value of values) {
    if (value !== undefined) return value;
  }
  return undefined;
}

function uniqueNames(values: Array<string | undefined>): string[] {
  const out: string[] = [];
  for (const value of values) {
    const name = typeof value === "string" ? value.trim() : "";
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

function normalizePluginLoadingMode(
  value: unknown
): "source" | "npm" | "auto" {
  const mode = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (mode === "source" || mode === "npm" || mode === "auto") return mode;
  throw commandLineError(
    `Unknown plugin loading mode "${String(
      value
    )}"; expected source, npm, or auto`
  );
}

function mergePluginNames(
  explicit: string[] | undefined,
  fromEnv: string[],
  fromCli: string[] | undefined,
  defaults: readonly string[] = []
): string[] {
  if (explicit) return uniqueNames(explicit);
  return resolveEnabledPlugins(fromEnv, fromCli ?? [], defaults);
}

function normalizeDefaultModelConfig(
  config?: AgentDefaultModelConfig
): AgentDefaultModelConfig | undefined {
  if (!config) return undefined;
  const provider = config.provider?.trim();
  const model = config.model?.trim();
  const agents: AgentDefaultModelConfig["agents"] = {};
  for (const [agentId, selection] of Object.entries(config.agents ?? {})) {
    const id = agentId.trim();
    const value = selection?.model?.trim();
    if (!id || !value) continue;
    agents[id] = {
      ...(selection.provider?.trim() ? { provider: selection.provider.trim() } : {}),
      model: value,
    };
  }
  if (!provider && !model && Object.keys(agents).length === 0) return undefined;
  return {
    ...(provider ? { provider } : {}),
    ...(model ? { model } : {}),
    ...(Object.keys(agents).length ? { agents } : {}),
  };
}

/**
 * @description Resolve and validate the boot configuration
 * @summary Applies the explicit > command line > environment > default
 * precedence, validates the profile name, port, host, persistence adapter, and
 * agent default model shape, and returns the pass-through command-line
 * arguments. When `resetData` is explicitly enabled for a non-RAM adapter, the
 * target is validated with `assertSafeResetTarget` (realpath resolution of the
 * target and symlink-free allowed-root candidates, refusing unsafe, shallow, or
 * symlinked targets and failing closed when no valid allowed root remains). An
 * invalid value raises `ConfigurationError` instead of falling back silently.
 * @param {HarnessBootstrapOptions} [options] - bootstrap overrides and command line.
 * @return {ResolvedHarnessBootConfig} the normalized boot configuration.
 * @throws {HarnessError} named `ConfigurationError` for an invalid boot value.
 * @function resolveHarnessBootConfig
 * @category Server
 */
export function resolveHarnessBootConfig(
  options: HarnessBootstrapOptions = {}
): ResolvedHarnessBootConfig {
  const parsed = options.commandLine
    ? parseHarnessCommandLine(options.commandLine)
    : { options: {} as HarnessCommandLineOptions, rest: [], help: false };
  if (parsed.help) {
    throw commandLineError("Harness help was requested");
  }
  const cli = parsed.options;

  const profile = String(
    firstDefined(options.profile, cli.profile, env.harness.profile, "web")
  ).trim();
  if (!BUILTIN_PROFILES[profile]) {
    throw commandLineError(
      `Unknown harness profile "${profile}"; expected one of: ${Object.keys(
        BUILTIN_PROFILES
      ).join(", ")}`
    );
  }

  const port = Number(
    firstDefined(options.port, cli.port, env.harness.port, 3080)
  );
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw commandLineError(
      `Invalid harness port "${String(port)}"; expected an integer between 0 and 65535`
    );
  }

  const host = String(
    firstDefined(options.host, cli.host, env.harness.host, "127.0.0.1")
  ).trim();
  if (!host) {
    throw commandLineError("The harness host must not be empty");
  }

  const adapter = firstDefined(
    options.persistence?.adapter,
    cli.persistence?.adapter,
    env.persistence.adapter,
    "fs"
  ) as HarnessPersistenceAdapter;
  if (adapter !== "fs" && adapter !== "ram") {
    throw commandLineError(
      `Unknown persistence adapter "${String(
        adapter
      )}"; expected fs or ram`
    );
  }

  const root = firstDefined(
    options.persistence?.root,
    cli.persistence?.root,
    undefined
  );
  const alias = firstDefined(options.persistence?.alias, env.persistence.alias, "harness");
  const watch = firstDefined(options.persistence?.watch, env.persistence.watch, false);

  const patchPath = firstDefined(
    options.patchPath,
    cli.patchPath,
    harnessHomePath("harness.patch.json")
  );

  const resolvedRoot = root ?? resolvePersistenceRoot();
  const resetData = Boolean(firstDefined(options.resetData, cli.resetData));
  if (resetData && adapter !== "ram") {
    assertSafeResetTarget(resolvedRoot);
  }

  return {
    profile,
    port,
    host,
    persistence: {
      adapter,
      root: resolvedRoot,
      alias: alias as string,
      watch: Boolean(watch),
    },
    pluginRoots: firstDefined(options.pluginRoots, cli.pluginRoots),
    pluginSourceRoots: options.pluginSourceRoots,
    pluginLoadingMode: normalizePluginLoadingMode(
      firstDefined(options.pluginLoadingMode, env.plugins.mode, "auto")
    ),
    enabledPlugins: mergePluginNames(
      options.enabledPlugins,
      envStringArray(env.plugins.enabled),
      cli.enabledPlugins,
      DEFAULT_ENABLED_PLUGINS
    ),
    disabledPlugins: mergePluginNames(
      options.disabledPlugins,
      envStringArray(env.plugins.disabled),
      cli.disabledPlugins
    ),
    patchPath,
    resetData,
    agentDefaultModel: normalizeDefaultModelConfig(
      firstDefined(options.agentDefaultModel, cli.agentDefaultModel)
    ),
    rest: parsed.rest,
  };
}

async function applyAgentDefaultModelConfig(
  registry: AgentDefaultModelRegistry,
  llm: LlmSelector,
  config: AgentDefaultModelConfig
): Promise<void> {
  const provider = config.provider?.trim();
  const model = config.model?.trim();
  const agents = config.agents ?? {};
  if (!provider && !model && Object.keys(agents).length === 0) return;
  if (provider || model) {
    const resolved = llm.resolveSelection({ provider, model });
    if (provider && resolved.provider !== provider) {
      throw commandLineError(
        `Invalid agent default model provider "${provider}"; available providers: ${llm
          .providers()
          .map((entry) => entry.id)
          .join(", ")}`
      );
    }
    if (model && resolved.model !== model) {
      throw commandLineError(
        `Invalid agent default model "${model}" for provider "${resolved.provider}"`
      );
    }
    const alreadyActive =
      llm.ready &&
      llm.provider === resolved.provider &&
      llm.modelName === resolved.model;
    if (!alreadyActive) {
      await llm.selectProvider(resolved.provider, { model: resolved.model });
    }
    llm.setDefaultSelection({
      provider: resolved.provider,
      model: resolved.model,
    });
    registry.setDefault({ provider: resolved.provider, model: resolved.model });
  }
  for (const [agentId, selection] of Object.entries(agents)) {
    const resolved = llm.resolveSelection({
      provider: selection.provider,
      model: selection.model,
    });
    if (selection.provider && resolved.provider !== selection.provider) {
      throw commandLineError(
        `Invalid default model provider "${selection.provider}" for agent "${agentId}"`
      );
    }
    if (resolved.model !== selection.model) {
      throw commandLineError(
        `Invalid default model "${selection.model}" for agent "${agentId}"`
      );
    }
    registry.setAgentDefault(agentId, {
      provider: resolved.provider,
      model: resolved.model,
    });
  }
}

/**
 * @description Report whether a resolved path is equal to or inside a parent.
 * @param {string} child - candidate path to test.
 * @param {string} parent - root path that may contain `child`.
 * @returns {boolean} `true` when `child` equals `parent` or lies beneath it.
 * @function isPathWithin
 * @private
 */
function isPathWithin(child: string, parent: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * @description Resolve the configured harness home directory.
 * @summary Reads `HARNESS__HOME`, defaults to `~/.decaf-harness`, expands a
 * leading `~`, and returns an absolute path used as one allowed reset root.
 * @returns {string} the absolute harness home path.
 * @function harnessHomeFromEnv
 * @private
 */
function harnessHomeFromEnv(): string {
  const configured = process.env.HARNESS__HOME?.trim() || "~/.decaf-harness";
  const expanded = configured.startsWith("~")
    ? join(homedir(), configured.replace(/^~\/?/, ""))
    : configured;
  return resolvePath(expanded);
}

/**
 * @description Resolve a path through realpath while tolerating a missing tail.
 * @summary Existing symlinks anywhere in the path are resolved with
 * `realpathSync`; when the target does not exist yet, resolution begins at the
 * nearest existing ancestor and re-appends the missing path segments. This
 * allows the reset guard to compare only real resolved paths and remove the
 * resolved target.
 * @param {string} input - absolute or relative path to resolve.
 * @returns {string} the real absolute path, or the best-effort absolute path
 * when no ancestor resolves.
 * @private
 */
function realPathAllowingMissing(input: string): string {
  const absolute = resolvePath(input);
  const missing: string[] = [];
  let cursor = absolute;
  for (;;) {
    try {
      const real = realpathSync(cursor);
      return missing.length ? join(real, ...missing.reverse()) : real;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw error;
      const parent = dirname(cursor);
      if (parent === cursor) return absolute;
      missing.push(basename(cursor));
      cursor = parent;
    }
  }
}

/**
 * @description Resolve a path to its real absolute form only when no path
 * component is a symbolic link.
 * @summary Walks every segment of the normalized absolute path with `lstat`,
 * rejecting the path when any existing component is a symbolic link. A missing
 * tail returns the absolute path unchanged; otherwise the resolved `realpath`
 * is accepted only when it equals the normalized absolute path. Returns
 * `undefined` on a symlink, a resolution mismatch, or any filesystem error
 * other than `ENOENT`.
 * @param {string} input - absolute or relative path to validate.
 * @returns {(string|undefined)} the symlink-free real path, or `undefined`
 * when validation fails.
 * @private
 */
function symlinkFreeRealPath(input: string): string | undefined {
  const absolute = resolvePath(input);
  const root = parsePath(absolute).root;
  const segments = absolute.slice(root.length).split(sep).filter(Boolean);
  let cursor = root;
  for (const segment of segments) {
    cursor = join(cursor, segment);
    try {
      const stat = lstatSync(cursor);
      if (stat.isSymbolicLink()) return undefined;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        return absolute;
      }
      return undefined;
    }
  }
  try {
    const resolved = realpathSync(absolute);
    return resolved === absolute ? resolved : undefined;
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return absolute;
    return undefined;
  }
}

/**
 * @description Guard a destructive persistence reset against unsafe targets.
 * @summary Resolves the target and the allowed-root candidates (`HARNESS__HOME`
 * and `<cwd>/.harness`) and compares only real resolved paths. Refuses `/`, the
 * home directory, the working directory or any ancestor of it, shallow paths,
 * symlinked targets, the resolved filesystem root, and any target resolving to
 * the home directory or an ancestor of it or to the working directory or an
 * ancestor of it. Allowed-root candidates are validated symlink-free across
 * their entire path; candidates that are `/`, home or an ancestor of home, cwd
 * or an ancestor of cwd, or shallow are dropped before validation, and
 * resolved candidates repeating those exclusions are dropped as well. The
 * guard fails closed when no valid allowed root remains, refusing any target
 * not contained in a remaining allowed root.
 * @param {string} root - configured persistence root to reset.
 * @returns {string} the resolved real target path to remove.
 * @throws {HarnessError} `ConfigurationError` (400) when the target is refused.
 * @function assertSafeResetTarget
 * @private
 */
function assertSafeResetTarget(root: string): string {
  const target = resolvePath(root);
  const cwd = resolvePath(process.cwd());
  const home = resolvePath(homedir());
  const filesystemRoot = resolvePath("/");
  const refuse = (reason: string): never => {
    throw new HarnessError(
      `Refusing to reset persistence root "${root}": ${reason}`,
      "ConfigurationError",
      400
    );
  };
  if (target === filesystemRoot) refuse("it is the filesystem root");
  if (target === home) refuse("it is the home directory");
  if (isPathWithin(cwd, target)) {
    refuse("it is the working directory or an ancestor of it");
  }
  let targetStat;
  try {
    targetStat = lstatSync(target);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw error;
    targetStat = undefined;
  }
  if (targetStat?.isSymbolicLink()) refuse("it is a symbolic link");
  const resolved = realPathAllowingMissing(target);
  const realCwd = realPathAllowingMissing(cwd);
  const realHome = realPathAllowingMissing(home);
  if (resolved === filesystemRoot) {
    refuse("it resolves to the filesystem root");
  }
  if (resolved === realHome || isPathWithin(realHome, resolved)) {
    refuse("it resolves to the home directory or an ancestor of it");
  }
  if (isPathWithin(realCwd, resolved)) {
    refuse("it resolves to the working directory or an ancestor of it");
  }
  if (resolved.split(sep).filter(Boolean).length < 2) {
    refuse("it resolves to a shallow system path");
  }
  const allowedRoots: string[] = [];
  for (const candidate of [
    harnessHomeFromEnv(),
    resolvePath(cwd, ".harness"),
  ]) {
    const normalizedCandidate = resolvePath(candidate);
    if (normalizedCandidate === filesystemRoot) continue;
    if (
      normalizedCandidate === realHome ||
      isPathWithin(realHome, normalizedCandidate)
    ) {
      continue;
    }
    if (
      normalizedCandidate === realCwd ||
      isPathWithin(realCwd, normalizedCandidate)
    ) {
      continue;
    }
    if (normalizedCandidate.split(sep).filter(Boolean).length < 2) continue;
    const resolvedCandidate = symlinkFreeRealPath(normalizedCandidate);
    if (!resolvedCandidate) continue;
    if (resolvedCandidate === filesystemRoot) continue;
    if (
      resolvedCandidate === realHome ||
      isPathWithin(realHome, resolvedCandidate)
    ) {
      continue;
    }
    if (
      resolvedCandidate === realCwd ||
      isPathWithin(realCwd, resolvedCandidate)
    ) {
      continue;
    }
    if (resolvedCandidate.split(sep).filter(Boolean).length < 2) continue;
    allowedRoots.push(resolvedCandidate);
  }
  const allowed = allowedRoots.some((base) => isPathWithin(resolved, base));
  if (!allowed) {
    refuse(
      "it is outside the harness home and the default <cwd>/.harness data directory"
    );
  }
  return resolved;
}

/**
 * @description Boot the harness server
 * @summary Orders boot exactly as the plan requires: the configured
 * persistence adapter is constructed and initialized first, then registered
 * `ClientBasedService` instances boot, then the session log and server models
 * are attached to that adapter, then built-in profile bundles register, then
 * allowlisted installed plugin bundles register, then the user patch overlay
 * applies, and only then is the Nest application created so generated model
 * routes include plugin models. Middleware is installed in this order: the
 * Host-header guard (with write-request Origin/JSON content-type mediation),
 * then the REST auth guard, then the live-event-stream auth guard, then CORS.
 * When the server is bound to a non-loopback host without
 * `HARNESS__AUTH__TOKEN`, boot logs a warning because
 * {@link createRestAuthGuard} and {@link createStreamAuthGuard} will then
 * reject every REST request and live event stream. When `resetData` is set,
 * boot re-runs the symlink-free allow-root guard (refusing unsafe, shallow, or
 * symlinked targets and failing closed when no valid allowed root remains) and
 * removes only the resolved target.
 * @param {HarnessBootstrapOptions} [options] - bootstrap overrides.
 * @return {Promise<HarnessServer>} the booted server (not yet listening).
 * @function bootstrapHarnessServer
 * @category Server
 */
export async function bootstrapHarnessServer(
  options: HarnessBootstrapOptions = {}
): Promise<HarnessServer> {
  const log = Logging.for("HarnessServerBootstrap");
  // Bundles forward this context into runtime service calls that resolve a
  // context through `Service.context` with `allowCreate = true`, which reads
  // the `operation` flag. Seed it so an operation-less context cannot throw
  // `Key operation does not exist in accumulator` from a plugin handler.
  const context = new Context().accumulate({ operation: "plugin" });
  const config = resolveHarnessBootConfig(options);
  if (config.rest.length) {
    log.debug("Harness command line handed arguments to the application", {
      rest: config.rest,
    });
  }
  const adapterKind: HarnessPersistenceAdapter = config.persistence.adapter;
  const root = config.persistence.root;
  const alias = config.persistence.alias;
  const watch = config.persistence.watch;
  const defaultModels = new AgentDefaultModelRegistry();

  if (config.resetData) {
    if (adapterKind === "ram") {
      log.info("Skipping --reset-data because the RAM adapter holds no files");
    } else {
      const target = assertSafeResetTarget(root);
      await rm(target, { recursive: true, force: true });
      log.info("Reset harness persistence root before boot", { root: target });
    }
  }

  const conf =
    adapterKind === "ram"
      ? { user: "harness" }
      : { user: "harness", rootDir: root, watch };
  const AdapterClass =
    adapterKind === "ram" ? RamAdapter : HarnessFilesystemAdapter;
  const decaf: DecafModuleOptions = {
    conf: [[AdapterClass, conf, alias]],
    alias,
    autoControllers: false,
    autoServices: false,
    aggregations: false,
  } as unknown as DecafModuleOptions;

  log.info("Booting harness persistence", {
    adapter: adapterKind,
    alias,
    root: adapterKind === "ram" ? "memory" : root,
  });
  let adapter: Adapter<any, any, any, any>;
  try {
    const clients = await DecafCoreModule.bootPersistence(decaf);
    adapter = clients[0];
  } catch (error) {
    throw asHarnessError(
      error,
      `Failed to boot the ${adapterKind} persistence adapter`,
      "PersistenceBootError"
    );
  }
  if (!adapter) {
    throw new HarnessError(
      `Persistence boot produced no ${adapterKind} adapter`,
      "PersistenceBootError"
    );
  }

  /**
   * Register the process-wide LLM credential resolver as a per-request
   * resolver **before** `Service.boot()`: `LlmSelector` boots eagerly with the
   * other services and captures `getDefaultLlmCredentialResolver()` while
   * resolving its provider config, so registering afterwards would leave the
   * provider with no resolver (and make a `${credential:...}` reference fail to
   * boot). The `defaultOrgResolver` is the single-organization fallback: it is
   * used when a request carries no scope or when the scoped lookup is
   * unresolved inside the default tenant. A request that names a different
   * tenant fails closed instead of borrowing the default-org binding. The
   * resolved secret value is confined to the resolver/provider call and is
   * never logged or returned to a caller of this bootstrap.
   */
  const effectiveBindings = Service.get<EffectiveBindingResolver>(
    "harness-effective-bindings"
  );
  const defaultScope = { organizationId: DEFAULT_ORGANIZATION_ID };
  const secretStore = Service.get<HarnessSecretStore>("harness-secret-store");
  const credentialStore = new HarnessCredentialStore(secretStore);
  const defaultOrgResolver = scopedCredentialResolver(
    effectiveBindings,
    credentialStore,
    defaultScope
  );
  setDefaultLlmCredentialResolver(
    perRequestScopedCredentialResolver(
      effectiveBindings,
      defaultOrgResolver,
      credentialStore,
      defaultScope
    )
  );

  /**
   * Attach the harness models to the booted adapter **before** `Service.boot()`.
   * The credential resolver reads `CredentialBinding` during boot (a provider
   * configured with `${credential:...}` resolves its reference in
   * `BaseLlmService.initialize`), and `ModelService.forModel` resolves the
   * model's flavour when no alias is passed. Registering the repositories here
   * flips each model's flavour onto the active adapter (fs or RAM) so the
   * boot-time credential lookup reaches the adapter that was actually booted
   * instead of the default flavour; on RAM an unregistered default flavour
   * raises `No Adapter registered`, which would abort a reference-configured
   * boot.
   */
  for (const model of HARNESS_SERVER_MODELS) {
    Repository.forModel(model as any, adapter.alias);
  }

  await Service.boot();

  const sessions = Service.get<SessionLogService>("harness-sessions");
  await sessions.initialize(
    {
      adapter: adapter.flavour as SessionLogAdapterKind,
      alias: adapter.alias,
      root,
      watch,
    }
  );

  const bus = Service.get<EventBus>("harness-event-bus");
  const contributions = new ContributionRegistry(bus);
  const registry = Service.get<HarnessRegistry>("harness-registry");
  const tools = Service.get<ToolRegistry>("harness-tools");
  const prompts = Service.get<SystemPromptService>("harness-prompts");
  const skills = Service.get<SkillRegistryService>("harness-skills");
  const skillCatalog = Service.get<SkillCatalogPublisher>(
    "harness-skill-catalog"
  );
  const agents = Service.get<AgentLoopService>("harness-agents");
  const llm = Service.get<LlmSelector>("harness-llm");
  const sse = Service.get<SseBridgeService>("harness-sse");
  const settings = Service.get<SettingsService>("harness-settings");
  const loader = Service.get<PluginLoaderService>("harness-plugins");

  const profile = resolveProfile(config.profile);
  const builtinPlugin: InstalledPlugin = {
    name: "@decaf-ts/harness",
    version: "builtin",
    directory: process.cwd(),
    manifest: { bundles: [...profile.bundles] },
  };

  const pluginAuth: PluginHttpAuth = {};
  const pluginHttp = new PluginHttpRegistry(
    (name) => loader.isEnabled(name),
    pluginAuth
  );
  const extraControllers: Array<any> = [];
  const runtimeControllerMount: {
    mount?: (
      pluginName: string,
      controller: any,
      options?: { always?: boolean }
    ) => () => void;
  } = {};
  const contextFor = (plugin: InstalledPlugin): BundleContext => ({
    plugin,
    context,
    bus,
    registry,
    sessions,
    tools,
    prompts,
    skills,
    skillCatalog,
    agents,
    llm,
    secrets: secretStore,
    plugins: loader,
    registerModel: (model) => registerAdapterModel(adapter.alias, model),
    effect: () => undefined,
    enableSse: () => sse.enable(),
    registerLlmProvider: (contribution) => {
      const disposeProvider = llm.registerProvider(contribution);
      const disposeCatalog = contributions.registerLlmProvider(contribution);
      return () => {
        disposeCatalog();
        disposeProvider();
      };
    },
    registerController: (controller: any, options?: { always?: boolean }) => {
      if (runtimeControllerMount.mount) {
        return runtimeControllerMount.mount(plugin.name, controller, options);
      }
      extraControllers.push(controller);
      if (options?.always !== true) {
        pluginHttp.registerController(plugin.name, controller);
      }
      let disposed = false;
      return () => {
        if (disposed) return;
        disposed = true;
        const index = extraControllers.indexOf(controller);
        if (index >= 0) extraControllers.splice(index, 1);
      };
    },
    registerRoute: (route) => pluginHttp.registerRoute(plugin.name, route),
    registerCommand: (registration) =>
      loader.commands.register(registration, {
        pluginId: plugin.manifest.id ?? plugin.name,
      }),
  });

  const unwinders: Array<() => void> = [];
  log.info(`Mounting harness profile "${profile.name}"`, {
    bundles: profile.bundles,
  });
  for (const name of profile.bundles) {
    const bundle = resolveBundle(name);
    await registerBundle(bundle, contextFor(builtinPlugin), unwinders);
  }

  const roots =
    config.pluginRoots ??
    unique([
      ...envStringArray(env.plugins.roots),
      join(process.cwd(), "node_modules"),
      harnessHomePath("plugins"),
    ]);
  const patchPath =
    config.patchPath === false ? undefined : config.patchPath;
  const loadingMode = config.pluginLoadingMode;
  // Compiled-source plugins are the harness `plugins/*` folders: each is a
  // built plugin package loaded in place. This is NOT the same thing as an npm
  // workspace (the `workspaces` field in package.json) nor a harness workspace
  // (a folder on disk an agent can browse). Loading them in place is what lets
  // the harness run without npm-workspace symlinks.
  const compiledPluginDirs =
    loadingMode === "npm"
      ? []
      : options.pluginDirs === undefined
        ? await compiledSourcePluginDirs(join(process.cwd(), "plugins"))
        : [];
  const sourceRoots =
    loadingMode === "npm"
      ? []
      : unique([
          ...envStringArray(env.plugins.sourceRoots),
          ...(config.pluginSourceRoots ?? []),
        ]);
  loader.initialize(
    {
      roots,
      sourceRoots,
      loadingMode,
      pluginDirs: unique([...compiledPluginDirs, ...(options.pluginDirs ?? [])]),
      enabled: config.enabledPlugins,
      disabled: config.disabledPlugins,
      adapterAlias: adapter.alias,
      installRoot: harnessHomePath("plugins"),
      registries: envStringArray(env.plugins.registries),
      contributions,
      persistEnabled: async (name: string, enabled: boolean) => {
        if (!patchPath) return;
        await updateHarnessPatch(
          patchPath,
          (current: HarnessPatch) =>
            patchSetPluginEnabled(current, name, enabled),
          log
        );
        log.info(`Persisted plugin "${name}" ${enabled ? "enable" : "disable"}`);
      },
    },
    contextFor
  );
  await loader.activateAll();

  let patch: HarnessPatch | undefined;
  if (patchPath) {
    patch = await readHarnessPatch(patchPath, log);
    if (patch) {
      unwinders.push(...applyPatchPromptSections(patch, prompts));
      await applyHarnessPatch(
        { settings: patch.settings, plugins: patch.plugins },
        { settings, loader }
      );
    }
  }

  // Explicit options and the command line win over the patch overlay. The
  // default-model registry is populated after plugin activation so a
  // contributed provider is already registered when it is selected.
  const defaultConfig = normalizeDefaultModelConfig(
    firstDefined(config.agentDefaultModel, patch?.agentDefaultModel)
  );
  if (defaultConfig) {
    await applyAgentDefaultModelConfig(defaultModels, llm, defaultConfig);
    log.info("Configured agent default model", {
      provider: defaultModels.defaultSelection?.provider,
      model: defaultModels.defaultSelection?.model,
      perAgent: Object.keys(defaultConfig.agents ?? {}).length,
    });
  }

  const module = createHarnessServerModule({
    decaf,
    flavour: adapter.flavour,
    includeWeb: includesWebSurface(profile),
    controllerExposure: options.controllerExposure,
    extraControllers,
    contributions,
  });
  const port = config.port;
  const host = config.host;

  const app = await NestFactory.create<NestExpressApplication>(module, {
    logger: false,
    bodyParser: false,
  });
  // Branding uploads travel as JSON base64 (a 512 KB logo is about 700 KB of
  // base64); raise the body parser limit for the app while keeping the default
  // JSON and urlencoded parsers.
  app.useBodyParser("json", { limit: "2mb" });
  app.useBodyParser("urlencoded", { extended: true, limit: "2mb" });
  app.useGlobalFilters(
    new HarnessExceptionFilter(app.get(ModuleRef, { strict: false }))
  );
  const corsOrigins = envStringArray(env.harness.cors.origins);
  const authToken = (env.harness.auth?.token ?? "").trim();
  if (!isLoopbackHostname(host.trim().toLowerCase()) && !authToken) {
    log.warn(
      "Harness is bound to a non-loopback host without HARNESS__AUTH__TOKEN; REST and live event streams will reject every request"
    );
  }
  const hostConfig = resolveHostConfig();
  // The pre-router plugin middleware authenticates its own routes because the
  // REST guard exempts `/host` and hands it to the Nest host controllers. It
  // accepts the harness auth token (and the host token, which the host surface
  // already honours) plus the desktop session secret for the `/host` surface.
  pluginAuth.tokens = unique(
    [authToken, hostConfig.token].filter(
      (value): value is string => value.trim().length > 0
    )
  );
  pluginAuth.desktopSecret = hostConfig.desktopSecret;
  pluginAuth.required =
    pluginAuth.tokens.length > 0 ||
    !isLoopbackHostname(host.trim().toLowerCase());
  app.use(createHostGuard(host, corsOrigins));
  // CORS is registered before the auth guards so the express `cors` middleware
  // answers preflight `OPTIONS` for every surface, including the live event
  // streams, without each guard having to special-case it. The Host guard stays
  // first because it is the DNS-rebinding and CSRF fence, and it also sees
  // `OPTIONS`. The authenticated request that follows the preflight still
  // passes both auth guards.
  app.enableCors(corsOrigins.length ? { origin: corsOrigins } : { origin: false });
  app.use(createRestAuthGuard(host, authToken));
  app.use(createStreamAuthGuard(host, authToken));
  // Registered after the CORS, host, and auth middleware but before the Nest
  // router initializes on listen(). Runtime plugin routes therefore inherit
  // `Access-Control-Allow-Origin` and the same host/auth gates as controller
  // routes, while disabled plugin routes still answer 404 and enabled runtime
  // routes resolve without a restart.
  app.use(pluginHttp.middleware);
  runtimeControllerMount.mount = (pluginName, controller, options) =>
    pluginHttp.mountController(pluginName, controller, options);
  app.enableShutdownHooks();

  const server: HarnessServer = {
    app,
    adapter,
    sessions,
    settings,
    loader,
    contributions,
    sse,
    profile,
    port,
    host,
    config,
    defaultModel: defaultModels,
    async listen(): Promise<HarnessServer> {
      await app.listen(port, host);
      log.info(`Harness server listening on http://${host}:${port}`, {
        profile: profile.name,
      });
      return server;
    },
    async close(): Promise<void> {
      try {
        const statuses = await loader.status();
        for (const status of statuses) {
          if (status.enabled) await loader.disable(status.name);
        }
      } catch (error) {
        log.error(
          "Failed to unwind plugins during shutdown",
          asHarnessError(error, "Failed to unwind plugins", "PluginUnloadError")
        );
      }
      while (unwinders.length) {
        try {
          unwinders.pop()!();
        } catch (error) {
          log.error(
            "Failed to unwind a harness bundle effect",
            asHarnessError(error, "Bundle unwind failed", "BundleUnloadError")
          );
        }
      }
      try {
        contributions.dispose();
      } catch (error) {
        log.error(
          "Failed to dispose the plugin contribution catalog",
          asHarnessError(
            error,
            "Contribution catalog dispose failed",
            "PluginUnloadError"
          )
        );
      }
      await app.close();
      log.info("Harness server stopped");
    },
  };

  return server;
}

/**
 * @description Boot the harness server and start listening
 * @param {HarnessBootstrapOptions} [options] - bootstrap overrides.
 * @return {Promise<HarnessServer>} the listening server.
 * @function startHarnessServer
 * @category Server
 */
export async function startHarnessServer(
  options: HarnessBootstrapOptions = {}
): Promise<HarnessServer> {
  const server = await bootstrapHarnessServer(options);
  return server.listen();
}

async function registerBundle(
  bundle: HarnessBundle,
  base: BundleContext,
  unwinders: Array<() => void>
): Promise<void> {
  const disposers: Array<() => void> = [];
  const collector: BundleContext = {
    ...base,
    effect: (disposer: () => void) => disposers.push(disposer),
  };
  await bundle.register(collector);
  unwinders.push(...disposers);
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

/**
 * @description Discover built plugin packages to load from compiled source in place
 * @summary Scans a folder whose children are plugin packages (the harness
 * `plugins/*` build output) and returns the children that declare a
 * `decaf.plugin` manifest with an already-built entrypoint. This is the
 * compiled-source loading path and is deliberately named for plugin packages,
 * not "workspaces": a harness workspace is a folder on disk that an agent can
 * browse, and it has nothing to do with npm workspaces or this discovery.
 * @param {string} root - folder containing built plugin package folders.
 * @return {Promise<string[]>} directories that can load in place.
 */
async function compiledSourcePluginDirs(root: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const directories: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const directory = join(root, entry.name);
    try {
      const manifest = JSON.parse(
        await readFile(join(directory, "package.json"), "utf8")
      ) as Record<string, any>;
      const plugin = manifest?.decaf?.plugin;
      if (!plugin || typeof plugin !== "object") continue;
      const declared = Array.isArray(plugin.bundles)
        ? plugin.bundles.filter((value: unknown) => typeof value === "string")
        : [];
      const candidates: string[] = declared.length
        ? declared
        : [plugin.entry ?? manifest.main].filter(
            (value: unknown): value is string => typeof value === "string"
          );
      if (!candidates.length) continue;
      let built = false;
      for (const candidate of candidates) {
        try {
          await stat(join(directory, candidate));
          built = true;
          break;
        } catch {
          // keep probing the remaining declared entrypoints
        }
      }
      if (built) directories.push(directory);
    } catch {
      // a package without a readable manifest is not a local plugin build
    }
  }
  return directories;
}
