import "reflect-metadata";
import { createHash, timingSafeEqual } from "node:crypto";
import { RequestMethod } from "@nestjs/common";
import {
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  RESPONSE_PASSTHROUGH_METADATA,
  ROUTE_ARGS_METADATA,
  SSE_METADATA,
} from "@nestjs/common/constants";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum";
import { invokeRuntimeController } from "@decaf-ts/for-nest";
import { parseWebhookIngressPath } from "@decaf-ts/harness-plugin-sdk/webhook-path";
import { isSignedIn, remoteVisitorOf } from "@decaf-ts/harness-plugin-sdk/shared";
import { holdDeviceRoute } from "../../shared/remote/hold-route";
import { isObservable } from "rxjs";
import { Logging } from "@decaf-ts/logging";
import { HarnessError, PluginRouteConflictError } from "../../shared/errors";

export { PluginRouteConflictError };

/**
 * @description Raw Node/Express response handler used by a runtime plugin route.
 * @category Plugins
 */
export type PluginRouteHandler = (
  request: any,
  response: any,
  next: (error?: unknown) => void
) => void | Promise<void>;

/**
 * @description Authentication facts the plugin HTTP middleware enforces.
 * @summary The pre-router plugin middleware runs before the Nest host
 * controllers and after the REST guard deliberately exempts the `/host`
 * surface, so it must authenticate its own routes instead of relying on a
 * guard that skips their prefix.
 * @interface PluginHttpAuth
 * @category Plugins
 */
export interface PluginHttpAuth {
  /** Accepted bearer tokens (for example `HARNESS__AUTH__TOKEN`). */
  tokens?: ReadonlyArray<string>;
  /** Desktop session secret accepted on the reserved `/host` surface. */
  desktopSecret?: string;
  /** True when auth is mandatory (a token is configured or the bind is remote). */
  required?: boolean;
  /** Live answer of whether an account exists: once one does, auth is mandatory. */
  accountExists?: () => boolean;
}

/** Prefixes owned by the harness host/stream surface, not by plugins. */
const RESERVED_PREFIXES = ["/host", "/sse", "/events"] as const;

/** Header a desktop client presents instead of a bearer token. */
const HOST_DESKTOP_SECRET_HEADER = "x-harness-desktop-secret";

/**
 * @description Whether a request reads a file of an HTML preview
 * @summary `GET` or `HEAD` of `/files-preview/<ticket>/<path>` is exempt from
 * bearer authentication: a sandboxed frame cannot send a token, and the files
 * plugin checks the ticket. Dot segments, plain or encoded, do not match.
 * @param {string | undefined} method - the request HTTP method.
 * @param {string | undefined} rawUrl - the raw `req.url`.
 * @return {boolean} true only for a read below one ticket.
 * @function isFilesPreviewRequest
 * @category Plugins
 */
export function isFilesPreviewRequest(
  method: string | undefined,
  rawUrl: string | undefined
): boolean {
  if (!/^(GET|HEAD)$/i.test(method ?? "")) return false;
  // The query is ignored: pages version their assets with one.
  const match = /^\/files-preview\/[A-Za-z0-9_-]{43}\/([^?#\\]+)(\?[^#]*)?$/.exec(rawUrl ?? "");
  return !!match && !match[1].split("/").some((part) => /^(\.|%2e){1,2}$/i.test(part));
}

/**
 * @description Whether a request targets the one public webhook ingress route
 * @summary The only plugin request path exempt from bearer authentication and
 * the JSON/urlencoded body parsers (door 10): the exact lowercase `POST`
 * `/webhooks/github/<segment>` path with one segment of letters (upper or
 * lower case), digits, `.`, `_` or `-`, using the same shared path rule as the
 * webhook plugin settings. An upper-case prefix, trailing slashes, query
 * strings or fragments, percent escapes and `.`/`..` segments do not match and
 * go through the normal auth/body-parser path. The Host guard still applies,
 * and a disabled webhook plugin leaves no route for the request.
 * @param {string | undefined} method - the request HTTP method.
 * @param {string | undefined} rawUrl - the raw `req.url`.
 * @return {boolean} true only for the exact signed-ingress request path.
 * @function isWebhookIngressRequest
 * @category Plugins
 */
export function isWebhookIngressRequest(
  method: string | undefined,
  rawUrl: string | undefined
): boolean {
  if ((method ?? "").trim().toUpperCase() !== "POST") return false;
  return parseWebhookIngressPath(rawUrl) !== undefined;
}

/**
 * @description Whether a request reads a file of the git preview address
 * @summary `GET` of the exact lowercase `/git-preview/<ticket>/<path>` path is
 * exempt from bearer authentication: a sandboxed frame cannot send a token, and
 * the git plugin checks the ticket in constant time and confines the path by
 * real path. The ticket is 43 base64url characters, at least one path segment
 * follows, and no `.` or `..` segment, plain or encoded, matches. Any other
 * spelling goes through the normal authentication path.
 * @param {string | undefined} method - the request HTTP method.
 * @param {string | undefined} rawUrl - the raw `req.url`.
 * @return {boolean} true only for a read below one ticket.
 * @function isGitPreviewRequest
 * @category Plugins
 */
export function isGitPreviewRequest(
  method: string | undefined,
  rawUrl: string | undefined
): boolean {
  if ((method ?? "").trim().toUpperCase() !== "GET") return false;
  const match = /^\/git-preview\/[A-Za-z0-9_-]{43}\/([^?#\\]+)$/.exec(rawUrl ?? "");
  if (!match) return false;
  return !match[1]
    .split("/")
    .some((part) => part === "" || /^(?:\.|%2e){1,2}$/i.test(part));
}

/**
 * @description A plain HTTP route a plugin registers at runtime.
 * @summary Unlike a Nest controller, this descriptor does not need the Nest
 * module graph at boot; it is mounted by {@link PluginHttpRegistry} before the
 * framework router and can be added or removed while the server is running.
 * Removing it makes the path answer `404` on the next request.
 *
 * A path may contain `:name` segments and a trailing `*` wildcard; those are
 * mounted as a dynamic matcher and the handler receives the decoded captures
 * on `request.params`.
 * @interface PluginRouteDescriptor
 * @category Plugins
 */
export interface PluginRouteDescriptor {
  /** HTTP method or methods; defaults to `get`. */
  method?: string | ReadonlyArray<string>;
  /**
   * Absolute request path, for example `/runtime-feature/ping`, `/sessions/:id/rewind`
   * (`:id` captures one segment), or `/assets/*` (captures the rest).
   */
  path: string;
  /** Handler receiving the raw request and response. */
  handler: PluginRouteHandler;
}

/**
 * @description One live gateway route as exposed to inspection surfaces.
 * @interface MountedOwnerRoute
 * @category Plugins
 */
export interface MountedOwnerRoute {
  owner: string;
  surface: "route" | "controller" | "model";
  method: string;
  path: string;
  enabled: boolean;
}

/**
 * @description Options accepted when mounting a controller through the gateway.
 * @interface MountControllerOptions
 * @category Plugins
 */
export interface MountControllerOptions {
  managed?: boolean;
  surface?: "controller" | "model";
  always?: boolean;
}

interface ControllerGate {
  pluginName: string;
  prefixes: string[];
  routes: CompiledControllerRoute[];
}

const log = Logging.for("PluginHttpRegistry");

function normalizePath(raw: unknown): string {
  const value = typeof raw === "string" && raw.length ? raw : "/";
  const withoutQuery = value.split("?")[0].split("#")[0] || "/";
  const withLeading = withoutQuery.startsWith("/")
    ? withoutQuery
    : `/${withoutQuery}`;
  if (withLeading.length > 1 && withLeading.endsWith("/")) {
    return withLeading.replace(/\/+$/, "") || "/";
  }
  return withLeading;
}

function normalizeMethods(raw: PluginRouteDescriptor["method"]): string[] {
  const values = Array.isArray(raw) ? raw : raw ? [raw] : ["get"];
  return [...new Set(values.map((entry) => String(entry).trim().toLowerCase()))]
    .filter(Boolean);
}

interface CompiledControllerRoute {
  method: string;
  path: string;
  regexp: RegExp;
  keys: string[];
  /** Literal path segments: the more there are, the more specific the route. */
  staticSegments: number;
  handlerName: string;
  hasResponseParam: boolean;
  passthrough: boolean;
  sse: boolean;
  /** Status of a successful answer: the one of `@HttpCode`, or the default of the method. */
  status: number;
}

interface MountedController {
  owner: string;
  controller: any;
  managed: boolean;
  surface: "controller" | "model";
  routes: CompiledControllerRoute[];
  always: boolean;
}

interface BindingBase {
  canonicalKey: string;
  owner: string;
  surface: "route" | "controller" | "model";
  method: string;
  path: string;
  managed: boolean;
  active: boolean;
  always?: boolean;
  previous?: RouteBinding;
}

interface StaticRouteBinding extends BindingBase {
  kind: "static";
  handler: PluginRouteHandler;
}

interface DynamicRouteBinding extends BindingBase {
  kind: "dynamic";
  regexp: RegExp;
  keys: string[];
  handler: PluginRouteHandler;
}

interface ControllerRouteBinding extends BindingBase {
  kind: "controller";
  entry: MountedController;
  route: CompiledControllerRoute;
}

type RouteBinding =
  | StaticRouteBinding
  | DynamicRouteBinding
  | ControllerRouteBinding;

const REQUEST_BODY_METHODS = new Set(["post", "put", "patch", "delete"]);
const MAX_PLUGIN_BODY_BYTES = 100 * 1024;

function asPathArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string");
  }
  return typeof value === "string" ? [value] : [];
}

function joinRoutePath(prefix: string, subPath: string): string {
  const parts = [prefix, subPath]
    .flatMap((value) => String(value ?? "").split("/"))
    .map((segment) => segment.trim())
    .filter(Boolean);
  return normalizePath(`/${parts.join("/")}`);
}

function compileRoutePath(path: string): { regexp: RegExp; keys: string[] } {
  const keys: string[] = [];
  const segments = normalizePath(path)
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      if (segment.startsWith(":")) {
        keys.push(segment.slice(1).replace(/\*$/, ""));
        return segment.endsWith("*") ? "(.*)" : "([^/]+)";
      }
      if (segment === "*" || /^\*\w+$/.test(segment)) return "(.*)";
      return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    });
  const source = segments.length
    ? `^/${segments.join("/")}/?$`
    : "^/?$";
  return { regexp: new RegExp(source, "i"), keys };
}

function staticSegmentCount(path: string): number {
  return normalizePath(path)
    .split("/")
    .filter(
      (segment) =>
        Boolean(segment) &&
        !segment.startsWith(":") &&
        segment !== "*" &&
        !/^\*\w+$/.test(segment)
    ).length;
}

function requestMethodName(value: unknown): string {
  const method = Number(value);
  if (!Number.isFinite(method) || method === RequestMethod.ALL) return "all";
  const name = RequestMethod[method];
  return typeof name === "string" ? name.toLowerCase() : "get";
}

function controllerMethodNames(controller: any): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  let prototype = controller?.prototype;
  while (prototype && prototype !== Object.prototype) {
    for (const name of Object.getOwnPropertyNames(prototype)) {
      if (name === "constructor" || seen.has(name)) continue;
      const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
      if (!descriptor || typeof descriptor.value !== "function") continue;
      seen.add(name);
      names.push(name);
    }
    prototype = Object.getPrototypeOf(prototype);
  }
  return names;
}

function buildControllerRoutes(controller: any): CompiledControllerRoute[] {
  if (typeof controller !== "function") return [];
  const declaredPrefixes = asPathArray(Reflect.getMetadata(PATH_METADATA, controller));
  const prefixes = declaredPrefixes.length ? declaredPrefixes : [""];
  const routes: CompiledControllerRoute[] = [];
  for (const handlerName of controllerMethodNames(controller)) {
    const handler = controller.prototype?.[handlerName];
    if (typeof handler !== "function") continue;
    const methodMetadata = Reflect.getMetadata(METHOD_METADATA, handler);
    if (methodMetadata === undefined) continue;
    const subPaths = asPathArray(Reflect.getMetadata(PATH_METADATA, handler));
    const argsMetadata =
      Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, handlerName) ?? {};
    const hasResponseParam = Object.keys(argsMetadata).some(
      (key) => Number(key.split(":")[0]) === RouteParamtypes.RESPONSE
    );
    const passthrough = Boolean(
      Reflect.getMetadata(RESPONSE_PASSTHROUGH_METADATA, controller, handlerName)
    );
    const sse = Boolean(Reflect.getMetadata(SSE_METADATA, handler));
    const method = requestMethodName(methodMetadata);
    const status: number =
      Reflect.getMetadata(HTTP_CODE_METADATA, handler) ??
      (method === "post" ? 201 : 200);
    for (const prefix of prefixes) {
      for (const subPath of subPaths.length ? subPaths : [""]) {
        const path = joinRoutePath(prefix, subPath);
        const { regexp, keys } = compileRoutePath(path);
        routes.push({
          method,
          path,
          regexp,
          keys,
          staticSegments: staticSegmentCount(path),
          handlerName,
          hasResponseParam,
          passthrough,
          sse,
          status,
        });
      }
    }
  }
  return routes;
}

function readJsonBody(request: any): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (!request || typeof request.on !== "function") {
      resolve(undefined);
      return;
    }
    const contentType = String(request.headers?.["content-type"] ?? "").toLowerCase();
    if (!contentType.includes("application/json")) {
      resolve(undefined);
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    request.on("data", (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_PLUGIN_BODY_BYTES) {
        settled = true;
        reject(
          new HarnessError(
            "The plugin request body is too large",
            "PluginRouteError",
            413
          )
        );
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    request.on("end", () => {
      if (settled) return;
      settled = true;
      if (!chunks.length) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        resolve(undefined);
      }
    });
    request.on("error", (error: unknown) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

/**
 * @description Read a Nest controller's route prefixes for disable-time gating.
 * @summary Reads `PATH_METADATA`, normalizes each prefix, and lowercases it so
 * the gate can compare case-insensitively against Nest/Express routing; the
 * root prefix is dropped because it cannot be gated.
 * @param {unknown} controller The controller class registered by the plugin.
 * @returns {string[]} The canonicalized, de-duplicated prefixes.
 * @function controllerPrefixes
 */
function controllerPrefixes(controller: unknown): string[] {
  if (typeof controller !== "function") return [];
  const raw = Reflect.getMetadata(PATH_METADATA, controller);
  const values = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  return [
    ...new Set(values.map((entry) => normalizePath(entry).toLowerCase())),
  ].filter((entry) => entry !== "/");
}

function isReservedPath(path: string): boolean {
  const lower = path.toLowerCase();
  return RESERVED_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}/`)
  );
}

function isExactReservedRoot(path: string): boolean {
  const lower = path.toLowerCase();
  return RESERVED_PREFIXES.some((prefix) => lower === prefix);
}

function normalizeReservedPrefix(path: string): string {
  const lower = path.toLowerCase();
  for (const prefix of RESERVED_PREFIXES) {
    if (lower === prefix) return prefix;
    if (lower.startsWith(`${prefix}/`)) {
      return `${prefix}${path.slice(prefix.length)}`;
    }
  }
  return path;
}

function bearerTokenFrom(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return match ? match[1].trim() : undefined;
}

function tokensMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const digest = (value: string): Buffer =>
    createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(provided), digest(expected));
}

function methodMatches(routeMethod: string, method: string): boolean {
  return (
    routeMethod === "all" ||
    routeMethod === method ||
    (method === "head" && routeMethod === "get")
  );
}

function errorStatusOf(error: unknown): number | undefined {
  const candidate = error as any;
  if (!candidate) return undefined;
  if (typeof candidate.getStatus === "function") {
    try {
      const status = Number(candidate.getStatus());
      if (Number.isInteger(status) && status >= 400 && status <= 599) {
        return status;
      }
    } catch {
      // fall through to numeric fields
    }
  }
  for (const key of ["status", "statusCode", "code"]) {
    const value = Number(candidate[key]);
    if (Number.isInteger(value) && value >= 400 && value <= 599) {
      return value;
    }
  }
  return undefined;
}

function errorMessageOf(error: unknown): string {
  const message = (error as any)?.message;
  if (typeof message === "string" && message.length) return message;
  try {
    return String(error);
  } catch {
    return "Internal Server Error";
  }
}

function serializeSseLines(value: string, prefix: string): string {
  return value
    .split(/\r\n|\r|\n/)
    .map((line) => `${prefix}${line}\n`)
    .join("");
}

function formatSseMessage(
  message: unknown,
  lastEventId: number
): { text: string; nextId: number } {
  const raw =
    typeof message === "object" && message !== null
      ? (message as Record<string, any>)
      : { data: message };
  const commentOnly =
    raw.comment !== undefined &&
    raw.comment !== null &&
    raw.data === undefined &&
    raw.type === undefined &&
    raw.retry === undefined;
  const sanitize = (value: unknown): string =>
    String(value).replace(/[\r\n]/g, "");
  let id = raw.id;
  let nextId = lastEventId;
  if ((id === undefined || id === null) && !commentOnly) {
    nextId += 1;
    id = String(nextId);
  }
  let text = "";
  if (raw.type !== undefined && raw.type !== null) {
    text += `event: ${sanitize(raw.type)}\n`;
  }
  if (id !== undefined && id !== null) {
    text += `id: ${sanitize(id)}\n`;
  }
  if (raw.retry !== undefined && raw.retry !== null) {
    text += `retry: ${sanitize(raw.retry)}\n`;
  }
  if (raw.comment !== undefined && raw.comment !== null) {
    text += serializeSseLines(String(raw.comment), ": ");
  }
  if (raw.data !== undefined && raw.data !== null) {
    const data =
      typeof raw.data === "string" ? raw.data : JSON.stringify(raw.data);
    text += serializeSseLines(data, "data: ");
  }
  return { text: `${text}\n`, nextId };
}

/**
 * @description Live HTTP surface for plugin routes and plugin-owned controllers.
 * @summary The harness mounts one middleware from this registry before the Nest
 * router. It serves plain `registerRoute` descriptors (so a runtime feature can
 * add a backend route without a restart) and gates Nest controllers whose
 * plugin is disabled (so a disabled controller's routes answer `404` on the
 * next request). Both behaviours are driven by the live plugin loader state,
 * never by a snapshot taken at boot.
 * @class PluginHttpRegistry
 * @category Plugins
 */
export class PluginHttpRegistry {
  private readonly bindings = new Map<string, RouteBinding>();
  private readonly gates: ControllerGate[] = [];
  private readonly registeredControllers = new Set<unknown>();
  private resolveDependency?: (token: any) => unknown;

  /**
   * @param {function(string): boolean | undefined} enabledOf - returns the
   * live enabled state of a managed plugin, `undefined` when the plugin is not
   * managed by the loader (built-in bundles are never gated).
   */
  constructor(
    private readonly enabledOf: (pluginName: string) => boolean | undefined,
    private readonly auth: PluginHttpAuth = {}
  ) {}

  /**
   * @description Sets the dependency resolver used to instantiate controllers
   * @param {function(any): unknown} [resolver] - maps a provider token to an instance.
   * @return {void}
   * @method
   */
  setResolver(resolver?: (token: any) => unknown): void {
    this.resolveDependency = resolver;
  }

  /**
   * @description Lists every mounted route with its owning plugin and live state
   * @return {MountedOwnerRoute[]} route ownership records for inspection.
   * @method
   */
  describeRoutes(): MountedOwnerRoute[] {
    return [...this.bindings.values()].map((binding) => ({
      owner: binding.owner,
      surface: binding.surface,
      method: binding.method,
      path: binding.path,
      enabled: this.bindingActive(binding),
    }));
  }

  private canonicalKey(method: string, path: string): string {
    return `${method} ${path.toLowerCase()}`;
  }

  private bindingActive(binding: {
    owner: string;
    managed: boolean;
    always?: boolean;
  }): boolean {
    if (binding.always === true) return true;
    if (!binding.managed) return true;
    return this.enabledOf(binding.owner) === true;
  }

  private assertNoConflict(
    owner: string,
    canonicalKey: string,
    method: string,
    path: string
  ): void {
    const existing = this.bindings.get(canonicalKey);
    if (!existing || existing.owner === owner) return;
    throw new PluginRouteConflictError(
      `Plugin route conflict for "${method.toUpperCase()} ${path}": owner "${existing.owner}" is already registered and owner "${owner}" cannot replace it`
    );
  }

  private installBinding(binding: RouteBinding): void {
    const existing = this.bindings.get(binding.canonicalKey);
    binding.previous =
      existing && existing.owner === binding.owner ? existing : undefined;
    binding.active = true;
    this.bindings.set(binding.canonicalKey, binding);
  }

  private removeBinding(binding: RouteBinding): void {
    binding.active = false;
    if (this.bindings.get(binding.canonicalKey) !== binding) return;
    let previous = binding.previous;
    while (previous && !previous.active) previous = previous.previous;
    if (previous) {
      this.bindings.set(binding.canonicalKey, previous);
    } else {
      this.bindings.delete(binding.canonicalKey);
    }
  }

  /**
   * @description Register a plain runtime HTTP route.
   * @summary A static path uses the exact-match table; a path containing
   * `:param` or `*` segments is compiled into a matcher and served only while
   * its owning plugin is enabled, so a runtime feature can add or remove a
   * dynamic route without a restart. The returned disposer removes it from both
   * tables.
   * @param {string} pluginName - owning plugin package name.
   * @param {PluginRouteDescriptor} descriptor - route method(s), path, handler.
   * @return {function(): void} a disposer that removes the route immediately.
   * @method
   */
  registerRoute(
    pluginName: string,
    descriptor: PluginRouteDescriptor
  ): () => void {
    const normalized = normalizePath(descriptor.path);
    if (isExactReservedRoot(normalized)) {
      throw new HarnessError(
        `Plugin route path "${normalized}" is reserved by the harness host/stream surface`,
        "PluginRouteError",
        400
      );
    }
    const path = normalizeReservedPrefix(normalized);
    const methods = normalizeMethods(descriptor.method);
    const dynamic = path.includes(":") || path.includes("*");
    const compiled = dynamic ? compileRoutePath(path) : undefined;
    const managed = this.enabledOf(pluginName) !== undefined;
    const bindings: RouteBinding[] = [];
    const seen = new Set<string>();
    for (const method of methods) {
      const canonicalKey = this.canonicalKey(method, path);
      if (seen.has(canonicalKey)) continue;
      seen.add(canonicalKey);
      this.assertNoConflict(pluginName, canonicalKey, method, path);
      const base = {
        canonicalKey,
        owner: pluginName,
        surface: "route" as const,
        method,
        path,
        managed,
        active: true,
      };
      if (compiled) {
        bindings.push({
          ...base,
          kind: "dynamic",
          regexp: compiled.regexp,
          keys: compiled.keys,
          handler: descriptor.handler,
        } as any);
      } else {
        bindings.push({
          ...base,
          kind: "static",
          handler: descriptor.handler,
        } as any);
      }
    }
    for (const binding of bindings) this.installBinding(binding);
    log.debug(`Mounted plugin route "${path}"`, {
      plugin: pluginName,
      methods,
      dynamic,
    });
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      for (const binding of bindings) this.removeBinding(binding);
      log.debug(`Unmounted plugin route "${path}"`, {
        plugin: pluginName,
        methods,
      });
    };
  }

  /**
   * @description Record a Nest controller's ownership for disable-time gating.
   * @summary The controller stays mounted in the Nest module, but the gate
   * answers `404` for every request under its path prefix while the owning
   * plugin is disabled and restores the real handler when it is enabled again.
   * Recording is idempotent; the returned disposer is a no-op so re-enabling a
   * plugin does not silently lose its gate.
   * @param {string} pluginName - owning plugin package name.
   * @param {unknown} controller - the controller class registered by the plugin.
   * @param {Object} [options] - registration options.
   * @param {boolean} [options.always] - when `true`, skips creating the
   * disable-time gate so the controller stays reachable while the plugin is
   * disabled.
   * @return {function(): void} an idempotent no-op disposer.
   * @method
   */
  registerController(
    pluginName: string,
    controller: unknown,
    options?: { always?: boolean }
  ): () => void {
    if (this.registeredControllers.has(controller)) return () => undefined;
    if (this.enabledOf(pluginName) === undefined) return () => undefined;
    const prefixes = controllerPrefixes(controller);
    if (!prefixes.length) return () => undefined;
    this.registeredControllers.add(controller);
    if (options?.always !== true) {
      this.gates.push({
        pluginName,
        prefixes,
        routes: buildControllerRoutes(controller),
      });
    }
    log.debug(`Gated plugin controller`, { plugin: pluginName, prefixes });
    return () => undefined;
  }

  /**
   * @description Mounts a controller under a plugin-owned, reversible route set
   * @summary Builds routes from controller decorators, rejects conflicts, gates
   * managed plugins by their live enabled state, and returns a disposer that
   * unmounts only this controller's routes.
   * @param {string} pluginName - owning plugin package name.
   * @param {unknown} controller - controller class to mount.
   * @param {MountControllerOptions} [options] - managed flag and route surface metadata.
   * @return {function(): void} idempotent disposer unmounting the routes.
   * @method
   */
  mountController(
    pluginName: string,
    controller: unknown,
    options: MountControllerOptions = {}
  ): () => void {
    const routes = buildControllerRoutes(controller);
    if (!routes.length) return () => undefined;
    const managed =
      options.managed ?? this.enabledOf(pluginName) !== undefined;
    const surface = options.surface ?? "controller";
    const always = options.always === true;
    const entry: MountedController = {
      owner: pluginName,
      controller,
      managed,
      surface,
      routes,
      always,
    };
    const bindings: ControllerRouteBinding[] = [];
    const seen = new Set<string>();
    for (const route of routes) {
      const canonicalKey = this.canonicalKey(route.method, route.path);
      if (seen.has(canonicalKey)) continue;
      seen.add(canonicalKey);
      this.assertNoConflict(
        pluginName,
        canonicalKey,
        route.method,
        route.path
      );
      bindings.push({
        canonicalKey,
        owner: pluginName,
        surface,
        method: route.method,
        path: route.path,
        managed,
        active: true,
        always,
        kind: "controller",
        entry,
        route,
      });
    }
    for (const binding of bindings) this.installBinding(binding);
    log.debug(`Mounted plugin controller routes at runtime`, {
      plugin: pluginName,
      surface,
      routes: routes.map((route) => `${route.method.toUpperCase()} ${route.path}`),
    });
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      for (const binding of bindings) this.removeBinding(binding);
      log.debug(`Unmounted plugin controller routes`, {
        plugin: pluginName,
        routes: routes.map((route) => `${route.method.toUpperCase()} ${route.path}`),
      });
    };
  }

  private findStaticRoute(
    method: string,
    path: string
  ): StaticRouteBinding | undefined {
    const binding = this.bindings.get(this.canonicalKey(method, path));
    if (!binding || binding.kind !== "static") return undefined;
    if (binding.path !== path) return undefined;
    return binding;
  }

  private findDynamicRoute(
    method: string,
    path: string
  ):
    | { binding: DynamicRouteBinding; params: Record<string, string> }
    | undefined {
    for (const binding of this.bindings.values()) {
      if (binding.kind !== "dynamic") continue;
      if (!methodMatches(binding.method, method)) continue;
      const match = binding.regexp.exec(path);
      if (!match) continue;
      const params: Record<string, string> = {};
      binding.keys.forEach((key, index) => {
        const raw = match[index + 1] ?? "";
        try {
          params[key] = decodeURIComponent(raw);
        } catch {
          params[key] = raw;
        }
      });
      return { binding, params };
    }
    return undefined;
  }

  /**
   * @description Finds the controller route that answers a request
   * @summary Every matching controller route is a candidate; the most specific one wins (more
   * literal segments, then fewer parameters), so a fixed route such as `GET /agents/rules`
   * answers as itself before `GET /agents/:id` whatever order the controllers were mounted in.
   * Equal specificity keeps the first mounted route.
   * @param {string} method - the request method.
   * @param {string} path - the request path, without query.
   * @return {{binding: ControllerRouteBinding, route: CompiledControllerRoute, params: Record<string, string>} | undefined} the winning route and its parameters.
   * @method
   */
  private findControllerRoute(
    method: string,
    path: string
  ):
    | {
        binding: ControllerRouteBinding;
        route: CompiledControllerRoute;
        params: Record<string, string>;
      }
    | undefined {
    let best:
      | {
          binding: ControllerRouteBinding;
          route: CompiledControllerRoute;
          match: RegExpExecArray;
        }
      | undefined;
    for (const binding of this.bindings.values()) {
      if (binding.kind !== "controller") continue;
      if (!methodMatches(binding.method, method)) continue;
      const route = binding.route;
      const match = route.regexp.exec(path);
      if (!match) continue;
      if (best) {
        if (route.staticSegments < best.route.staticSegments) continue;
        if (
          route.staticSegments === best.route.staticSegments &&
          route.keys.length >= best.route.keys.length
        ) {
          continue;
        }
      }
      best = { binding, route, match };
    }
    if (!best) return undefined;
    const { binding, route, match } = best;
    const params: Record<string, string> = {};
    route.keys.forEach((key, index) => {
      const raw = match[index + 1] ?? "";
      try {
        params[key] = decodeURIComponent(raw);
      } catch {
        params[key] = raw;
      }
    });
    return { binding, route, params };
  }

  private serveSse(
    value: unknown,
    request: any,
    response: any
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!isObservable(value)) {
        reject(
          new HarnessError(
            "SSE controller handler must return an Observable",
            "PluginRouteError",
            500
          )
        );
        return;
      }
      if (response?.writableEnded) {
        resolve();
        return;
      }
      const isHttp2 = (request?.httpVersionMajor ?? 1) > 1;
      const headers: Record<string, string> = {
        "Content-Type": "text/event-stream",
        ...(isHttp2 ? {} : { Connection: "keep-alive" }),
        "Cache-Control":
          "private, no-cache, no-store, must-revalidate, max-age=0, no-transform",
        Pragma: "no-cache",
        Expires: "0",
        "X-Accel-Buffering": "no",
      };
      if (typeof response.writeHead === "function") {
        response.writeHead(200, headers);
        response.flushHeaders?.();
      } else {
        response.status?.(200);
        for (const [name, headerValue] of Object.entries(headers)) {
          response.setHeader?.(name, headerValue);
        }
      }
      response.write?.("\n");
      if (String(request?.method ?? "").toLowerCase() === "head") {
        response.end?.();
        resolve();
        return;
      }
      let lastEventId = 0;
      let settled = false;
      let subscription: { unsubscribe(): void } | undefined;
      const cleanup = () => {
        response.removeListener?.("close", onClose);
        response.removeListener?.("finish", onClose);
        request?.socket?.removeListener?.("close", onClose);
        try {
          subscription?.unsubscribe();
        } catch {
          // ignore teardown errors
        }
      };
      const endStream = () => {
        if (!response.writableEnded) response.end?.();
        resolve();
      };
      const onClose = () => {
        if (settled) return;
        settled = true;
        cleanup();
        endStream();
      };
      response.on?.("close", onClose);
      request?.socket?.once?.("close", onClose);
      if (request?.socket?.destroyed || response?.writableEnded) {
        onClose();
        return;
      }
      try {
        subscription = value.subscribe({
          next: (message: unknown) => {
            if (settled) return;
            try {
              const formatted = formatSseMessage(message, lastEventId);
              lastEventId = formatted.nextId;
              response.write?.(formatted.text);
            } catch (error) {
              if (settled) return;
              settled = true;
              cleanup();
              if (!response.headersSent) {
                reject(error);
              } else {
                endStream();
              }
            }
          },
          error: (error: unknown) => {
            if (settled) return;
            settled = true;
            cleanup();
            if (!response.headersSent) {
              reject(error);
            } else {
              endStream();
            }
          },
          complete: () => {
            if (settled) return;
            settled = true;
            cleanup();
            endStream();
          },
        });
      } catch (error) {
        if (!settled) {
          settled = true;
          cleanup();
          reject(error);
        }
        return;
      }
      if (settled) {
        try {
          subscription?.unsubscribe();
        } catch {
          // ignore teardown errors
        }
      }
    });
  }

  private serveController(
    binding: ControllerRouteBinding,
    params: Record<string, string>,
    request: any,
    response: any,
    next: (error?: unknown) => void
  ): void {
    const entry = binding.entry;
    const route = binding.route;
    const run = async (): Promise<void> => {
      if (!this.bindingActive(binding)) {
        this.notFound(response);
        return;
      }
      const visitor = remoteVisitorOf(request);
      const requestMethod = String(request?.method ?? "GET");
      request.params = { ...(request.params ?? {}), ...params };
      if (visitor) {
        holdDeviceRoute(visitor, requestMethod, route.path, response);
      }
      const value = await invokeRuntimeController({
        controller: entry.controller,
        handlerName: route.handlerName,
        request,
        response,
        next,
        resolveDependency: this.resolveDependency,
      });
      if (route.sse) {
        await this.serveSse(value, request, response);
        return;
      }
      if (response.headersSent) return;
      if (route.hasResponseParam && !route.passthrough) return;
      const method = String(request?.method ?? route.method).toLowerCase();
      response.status(route.status);
      if (method === "head" || value === undefined) {
        response.end();
        return;
      }
      response.json(value);
    };
    const start = async (): Promise<void> => {
      const method = String(request?.method ?? "").toLowerCase();
      if (
        REQUEST_BODY_METHODS.has(method) &&
        request?.body === undefined &&
        typeof request?.on === "function"
      ) {
        const body = await readJsonBody(request);
        if (body !== undefined) request.body = body;
      }
      await run();
    };
    Promise.resolve()
      .then(start)
      .catch((error) => {
        if (response?.headersSent) {
          next(error);
          return;
        }
        const status = errorStatusOf(error);
        if (status === undefined) {
          next(error);
          return;
        }
        const body = JSON.stringify({
          status,
          error: errorMessageOf(error),
          timestamp: new Date().toISOString(),
          path: request?.url,
          method: request?.method,
        });
        if (typeof response?.status === "function") {
          response.status(status);
          response.setHeader?.(
            "content-type",
            "application/json; charset=utf-8"
          );
          response.end(body);
          return;
        }
        next(error);
      });
  }

  /**
   * @description Express-style middleware serving routed descriptors and gating.
   * @summary Runs before the Nest router. A disabled plugin's plain route is
   * absent from the table and answers `404`; a disabled plugin's Nest
   * controller is still mounted but blocked here, also with `404`.
   * @param {any} request - the incoming request.
   * @param {any} response - the response.
   * @param {function(unknown=): void} next - the express continuation.
   * @return {void}
   * @method
   */
  middleware = (request: any, response: any, next: (error?: unknown) => void): void => {
    const path = normalizePath(request?.url ?? request?.path ?? "/");
    const method = String(request?.method ?? "GET").toLowerCase();
    const route = this.findStaticRoute(method, path);
    const dynamicMatch = route
      ? undefined
      : this.findDynamicRoute(method, path);
    const controllerMatch =
      route || dynamicMatch
        ? undefined
        : this.findControllerRoute(method, path);
    const handled =
      route !== undefined ||
      dynamicMatch !== undefined ||
      controllerMatch !== undefined;
    const reserved = isReservedPath(path);
    const hostShell =
      path.toLowerCase() === "/host/shell" ||
      path.toLowerCase().startsWith("/host/shell/");

    const preflight = method === "options" && !handled;
    const webhookIngress = isWebhookIngressRequest(
      request?.method,
      request?.url ?? request?.path
    );
    const gitPreview = isGitPreviewRequest(
      request?.method,
      request?.url ?? request?.path
    );
    const filesPreview = isFilesPreviewRequest(
      request?.method,
      request?.url ?? request?.path
    );
    if (
      !preflight &&
      !webhookIngress &&
      !gitPreview &&
      !filesPreview &&
      this.authRequired(reserved) &&
      (handled || (reserved && !hostShell)) &&
      !this.authorized(request, reserved)
    ) {
      this.unauthorized(response);
      return;
    }

    if (route) {
      if (this.bindingActive(route)) {
        const visitor = remoteVisitorOf(request);
        const method = String(request?.method ?? "GET");
        const run = async (): Promise<void> => {
          if (visitor) {
            holdDeviceRoute(visitor, method, route.path, response);
          }
          const result = route.handler(request, response, next);
          if (result && typeof (result as Promise<void>).catch === "function") {
            await (result as Promise<void>);
          }
        };
        run().catch(next);
        return;
      }
      this.notFound(response);
      return;
    }

    if (dynamicMatch) {
      if (this.bindingActive(dynamicMatch.binding)) {
        const visitor = remoteVisitorOf(request);
        const method = String(request?.method ?? "GET");
        request.params = { ...(request.params ?? {}), ...dynamicMatch.params };
        const run = async (): Promise<void> => {
          if (visitor) {
            holdDeviceRoute(visitor, method, dynamicMatch.binding.path, response);
          }
          const result = dynamicMatch.binding.handler(request, response, next);
          if (result && typeof (result as Promise<void>).catch === "function") {
            await (result as Promise<void>);
          }
        };
        run().catch(next);
        return;
      }
      this.notFound(response);
      return;
    }

    if (controllerMatch) {
      this.serveController(
        controllerMatch.binding,
        controllerMatch.params,
        request,
        response,
        next
      );
      return;
    }

    for (const gate of this.gates) {
      if (!this.matchesGate(method, path, gate)) continue;
      if (this.enabledOf(gate.pluginName) !== true) {
        this.notFound(response);
        return;
      }
    }

    next();
  };

  /**
   * @description Decide whether a request must authenticate.
   * @summary Auth is required when the registry is explicitly `required`, when
   * any bearer token is configured, or - for the reserved `/host`, `/sse`, and
   * `/events` prefixes - when a desktop secret is configured, so a loopback
   * bind cannot leave that surface open with only the secret set.
   * @param {boolean} reserved True when the request path is under a reserved prefix.
   * @returns {boolean} True when authentication must be enforced.
   * @method
   */
  private authRequired(reserved: boolean): boolean {
    if (this.auth.required === true) return true;
    if (this.auth.accountExists?.() === true) return true;
    if (
      (this.auth.tokens ?? []).some(
        (token) => typeof token === "string" && token.trim().length > 0
      )
    ) {
      return true;
    }
    return reserved && (this.auth.desktopSecret ?? "").trim().length > 0;
  }

  private authorized(request: any, allowDesktopSecret: boolean): boolean {
    // An admitted remote visitor is signed in; the entry judged its Host and Origin.
    if (remoteVisitorOf(request)) return true;
    // A session cookie of the account, resolved by the account gate.
    if (isSignedIn(request)) return true;
    const headers = request?.headers ?? {};
    const bearer = bearerTokenFrom(headers.authorization);
    if (
      bearer &&
      (this.auth.tokens ?? []).some((token) =>
        tokensMatch(bearer, (token ?? "").trim())
      )
    ) {
      return true;
    }
    if (allowDesktopSecret) {
      const expected = (this.auth.desktopSecret ?? "").trim();
      const provided = headers[HOST_DESKTOP_SECRET_HEADER];
      if (
        expected &&
        typeof provided === "string" &&
        tokensMatch(provided.trim(), expected)
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * @description Test whether a request path falls under a gated controller
   * prefix.
   * @summary Compares case-insensitively, matching Nest/Express route matching,
   * so a mixed-case request cannot bypass a disabled controller's gate.
   * @param {string} path The request path.
   * @param {string[]} prefixes The lowercased controller prefixes.
   * @returns {boolean} True when the path equals or is nested under a prefix.
   * @method
   */
  private matchesPrefix(path: string, prefixes: readonly string[]): boolean {
    const lower = path.toLowerCase();
    for (const prefix of prefixes) {
      if (lower === prefix || lower.startsWith(`${prefix}/`)) return true;
    }
    return false;
  }

  /**
   * @description Test whether a request belongs to a gated controller
   * @summary When the controller exposes Nest route metadata, the gate matches
   * only those declared routes so another always-served controller on the same
   * prefix (a plugin's settings routes) is not blocked. Controllers without
   * route metadata keep the original prefix-wide gate.
   * @param {string} method Lowercased request method.
   * @param {string} path Normalized request path.
   * @param {ControllerGate} gate The controller gate.
   * @returns {boolean} True when the gate owns the request.
   * @method
   */
  private matchesGate(
    method: string,
    path: string,
    gate: ControllerGate
  ): boolean {
    if (gate.routes.length) {
      return gate.routes.some(
        (route) =>
          (route.method === "all" ||
            route.method === method ||
            (method === "head" && route.method === "get")) &&
          route.regexp.test(path)
      );
    }
    return this.matchesPrefix(path, gate.prefixes);
  }

  private notFound(response: any): void {
    if (typeof response?.status === "function") {
      response.status(404).end();
      return;
    }
    if (response) {
      response.statusCode = 404;
      response.end?.();
    }
  }

  private unauthorized(response: any): void {
    const body = JSON.stringify({
      statusCode: 401,
      message: "A valid bearer token is required for plugin routes",
      error: "Unauthorized",
    });
    if (typeof response?.status === "function") {
      response.status(401);
      response.setHeader?.("content-type", "application/json; charset=utf-8");
      response.setHeader?.("content-length", Buffer.byteLength(body, "utf8"));
      response.end(body);
      return;
    }
    if (response) {
      response.statusCode = 401;
      response.setHeader?.("content-type", "application/json; charset=utf-8");
      response.end?.(body);
    }
  }
}
