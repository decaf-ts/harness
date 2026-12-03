import "reflect-metadata";
import "../core/events/EventBus.js";
import "../core/registry/HarnessRegistry.js";
import "../core/session/SessionLogService.js";
import "../core/prompt/SystemPromptService.js";
import "../core/skills/SkillRegistryService.js";
import "../core/skills/SkillFsProvider.js";
import "../core/skills/SkillCatalogPublisher.js";
import "../core/agent/AgentLoopService.js";
import "../core/llm/LlmSelector.js";
import "../core/llm/DeepSeekLlmService.js";
import "../core/llm/MockLlmService.js";
import "../core/tools/ToolRegistry.js";
import "../core/tools/builtin/index.js";
import { join } from "node:path";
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
import { FilesystemAdapter } from "@decaf-ts/core/fs";
import { RamAdapter } from "@decaf-ts/core/ram";
import {
  DecafCoreModule,
  type DecafModuleOptions,
} from "@decaf-ts/for-nest";
import { Logging } from "@decaf-ts/logging";
import { AgentLoopService } from "../core/agent/AgentLoopService.js";
import { Context } from "@decaf-ts/core";
import { EventBus } from "../core/events/EventBus.js";
import { HarnessError, asHarnessError } from "../core/errors.js";
import { LlmSelector } from "../core/llm/LlmSelector.js";
import { SystemPromptService } from "../core/prompt/SystemPromptService.js";
import { HarnessRegistry } from "../core/registry/HarnessRegistry.js";
import {
  SessionLogService,
  type SessionLogAdapterKind,
} from "../core/session/SessionLogService.js";
import { SkillRegistryService } from "../core/skills/SkillRegistryService.js";
import { SkillCatalogPublisher } from "../core/skills/SkillCatalogPublisher.js";
import { ToolRegistry } from "../core/tools/ToolRegistry.js";
import {
  PluginLoaderService,
  registerAdapterModel,
} from "../plugins/PluginLoaderService.js";
import { ContributionRegistry } from "../plugins/contributions/ContributionRegistry.js";
import {
  includesWebSurface,
  resolveBundle,
  resolveProfile,
} from "../plugins/builtin/index.js";
import type {
  BundleContext,
  HarnessBundle,
  HarnessProfile,
  InstalledPlugin,
} from "../plugins/types.js";
import {
  applyHarnessPatch,
  applyPatchPromptSections,
  readHarnessPatch,
} from "./patch.js";
import { SseBridgeService } from "./events/sse.js";
import { HarnessExceptionFilter } from "./exception-filter.js";
import {
  HARNESS_SERVER_MODELS,
  createHarnessServerModule,
} from "./module.js";
import { SettingsService } from "./services/SettingsService.js";
import {
  env,
  envStringArray,
  harnessHomePath,
  resolvePersistenceRoot,
  type HarnessPersistenceAdapter,
} from "./env.js";

/**
 * @description Optional bootstrap overrides
 * @summary Environment values remain authoritative; these options are for
 * embedding and tests that need different ports, adapters, or plugin roots
 * without mutating the process environment.
 * @interface HarnessBootstrapOptions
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
  pluginDirs?: string[];
  enabledPlugins?: string[];
  disabledPlugins?: string[];
  patchPath?: string | false;
  controllerExposure?: Record<string, boolean | string[]>;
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
function canonicalStreamPath(rawUrl: string | undefined): string {
  return (rawUrl ?? "")
    .split("?", 1)[0]
    .toLowerCase()
    .replace(/\/+$/, "");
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
 * `?sessionId=` query parameter.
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
 * @description Boot the harness server
 * @summary Orders boot exactly as the plan requires: the configured
 * persistence adapter is constructed and initialized first, then registered
 * `ClientBasedService` instances boot, then the session log and server models
 * are attached to that adapter, then built-in profile bundles register, then
 * allowlisted installed plugin bundles register, then the user patch overlay
 * applies, and only then is the Nest application created so generated model
 * routes include plugin models. Middleware is installed in this order: the
 * Host-header guard (with write-request Origin/JSON content-type mediation),
 * then the live-event-stream auth guard, then CORS. When the server is bound to
 * a non-loopback host without `HARNESS__AUTH__TOKEN`, boot logs a warning
 * because {@link createStreamAuthGuard} will then reject every stream request.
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
  const adapterKind: HarnessPersistenceAdapter =
    options.persistence?.adapter ?? env.persistence.adapter;
  const root = options.persistence?.root ?? resolvePersistenceRoot();
  const alias = options.persistence?.alias ?? env.persistence.alias;
  const watch = options.persistence?.watch ?? env.persistence.watch;

  const conf =
    adapterKind === "ram"
      ? { user: "harness" }
      : { user: "harness", rootDir: root, watch };
  const AdapterClass = adapterKind === "ram" ? RamAdapter : FilesystemAdapter;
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

  for (const model of HARNESS_SERVER_MODELS) {
    Repository.forModel(model as any, adapter.alias);
  }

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

  const profile = resolveProfile(options.profile ?? env.harness.profile);
  const builtinPlugin: InstalledPlugin = {
    name: "@decaf-ts/harness",
    version: "builtin",
    directory: process.cwd(),
    manifest: { bundles: [...profile.bundles] },
  };

  const extraControllers: Array<any> = [];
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
    registerController: (controller: any) => {
      extraControllers.push(controller);
      let disposed = false;
      return () => {
        if (disposed) return;
        disposed = true;
        const index = extraControllers.indexOf(controller);
        if (index >= 0) extraControllers.splice(index, 1);
      };
    },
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
    options.pluginRoots ??
    unique([
      ...envStringArray(env.plugins.roots),
      join(process.cwd(), "node_modules"),
      harnessHomePath("plugins"),
    ]);
  loader.initialize(
    {
      roots,
      pluginDirs: options.pluginDirs,
      enabled: options.enabledPlugins ?? envStringArray(env.plugins.enabled),
      disabled:
        options.disabledPlugins ?? envStringArray(env.plugins.disabled),
      adapterAlias: adapter.alias,
      installRoot: harnessHomePath("plugins"),
      registries: envStringArray(env.plugins.registries),
      contributions,
    },
    contextFor
  );
  await loader.activateAll();

  const patchPath =
    options.patchPath === false
      ? undefined
      : options.patchPath ?? harnessHomePath("harness.patch.json");
  if (patchPath) {
    const patch = await readHarnessPatch(patchPath, log);
    if (patch) {
      unwinders.push(...applyPatchPromptSections(patch, prompts));
      await applyHarnessPatch(
        { settings: patch.settings, plugins: patch.plugins },
        { settings, loader }
      );
    }
  }

  const module = createHarnessServerModule({
    decaf,
    flavour: adapter.flavour,
    includeWeb: includesWebSurface(profile),
    controllerExposure: options.controllerExposure,
    extraControllers,
    contributions,
  });
  const port = options.port ?? env.harness.port;
  const host = options.host ?? env.harness.host;

  const app = await NestFactory.create(module, { logger: false });
  app.useGlobalFilters(
    new HarnessExceptionFilter(app.get(ModuleRef, { strict: false }))
  );
  const corsOrigins = envStringArray(env.harness.cors.origins);
  const authToken = (env.harness.auth?.token ?? "").trim();
  if (!isLoopbackHostname(host.trim().toLowerCase()) && !authToken) {
    log.warn(
      "Harness is bound to a non-loopback host without HARNESS__AUTH__TOKEN; live event streams will reject every request"
    );
  }
  app.use(createHostGuard(host, corsOrigins));
  app.use(createStreamAuthGuard(host, authToken));
  app.enableCors(corsOrigins.length ? { origin: corsOrigins } : { origin: false });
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
