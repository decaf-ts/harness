import "reflect-metadata";
import { createHash, timingSafeEqual } from "node:crypto";
import { RequestMethod } from "@nestjs/common";
import {
  METHOD_METADATA,
  PATH_METADATA,
  RESPONSE_PASSTHROUGH_METADATA,
  ROUTE_ARGS_METADATA,
} from "@nestjs/common/constants";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum";
import { DecafRequestContext, contextualizeRequestContext } from "@decaf-ts/for-nest";
import { Logging } from "@decaf-ts/logging";
import { HarnessError } from "../shared/errors";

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
}

/** Prefixes owned by the harness host/stream surface, not by plugins. */
const RESERVED_PREFIXES = ["/host", "/sse", "/events"] as const;

/** Header a desktop client presents instead of a bearer token. */
const HOST_DESKTOP_SECRET_HEADER = "x-harness-desktop-secret";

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

interface MountedRoute {
  key: string;
  method: string;
  path: string;
  pluginName: string;
  handler: PluginRouteHandler;
}

interface MountedDynamicRoute {
  key: string;
  method: string;
  path: string;
  regexp: RegExp;
  keys: string[];
  pluginName: string;
  handler: PluginRouteHandler;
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
  handlerName: string;
  hasResponseParam: boolean;
  passthrough: boolean;
}

interface MountedController {
  pluginName: string;
  controller: any;
  routes: CompiledControllerRoute[];
  always: boolean;
}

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
        keys.push(segment.slice(1));
        return "([^/]+)";
      }
      if (segment === "*") return "(.*)";
      return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    });
  const source = segments.length
    ? `^/${segments.join("/")}/?$`
    : "^/?$";
  return { regexp: new RegExp(source, "i"), keys };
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
    const method = requestMethodName(methodMetadata);
    for (const prefix of prefixes) {
      for (const subPath of subPaths.length ? subPaths : [""]) {
        const path = joinRoutePath(prefix, subPath);
        const { regexp, keys } = compileRoutePath(path);
        routes.push({
          method,
          path,
          regexp,
          keys,
          handlerName,
          hasResponseParam,
          passthrough,
        });
      }
    }
  }
  return routes;
}

function controllerParamValue(
  paramtype: number,
  data: string | undefined,
  request: any,
  response: any,
  next: (error?: unknown) => void
): unknown {
  switch (paramtype) {
    case RouteParamtypes.REQUEST:
      return request;
    case RouteParamtypes.RESPONSE:
      return response;
    case RouteParamtypes.NEXT:
      return next;
    case RouteParamtypes.BODY:
      return data && request?.body ? request.body[data] : request?.body;
    case RouteParamtypes.QUERY:
      return data ? request?.query?.[data] : request?.query;
    case RouteParamtypes.PARAM:
      return data ? request?.params?.[data] : request?.params;
    case RouteParamtypes.HEADERS:
      return data
        ? request?.headers?.[String(data).toLowerCase()]
        : request?.headers;
    case RouteParamtypes.IP:
      return request?.ip;
    default:
      return undefined;
  }
}

function controllerArguments(
  controller: any,
  handlerName: string,
  request: any,
  response: any,
  next: (error?: unknown) => void
): unknown[] {
  const metadata =
    Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, handlerName) ?? {};
  const args: unknown[] = [];
  for (const [key, value] of Object.entries(metadata as Record<string, any>)) {
    const [paramtype, index] = key.split(":");
    args[Number(index)] = controllerParamValue(
      Number(paramtype),
      value?.data,
      request,
      response,
      next
    );
  }
  return args;
}

function isRequestContextType(type: unknown): boolean {
  return (
    type === DecafRequestContext ||
    (typeof type === "function" && type.name === "DecafRequestContext")
  );
}

function instantiateController(controller: any, context: DecafRequestContext): any {
  const paramtypes = Reflect.getMetadata("design:paramtypes", controller);
  if (Array.isArray(paramtypes) && paramtypes.length) {
    return new controller(
      ...paramtypes.map((type) => (isRequestContextType(type) ? context : undefined))
    );
  }
  return controller.length > 0 ? new controller(context) : new controller();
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
  // Nest/Express route matching is case-insensitive, so the gate must store
  // prefixes in a canonical case and compare the request path the same way.
  // A mixed-case prefix would otherwise leak a disabled controller's routes.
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

/**
 * Normalize the case of a reserved prefix so `/HOST/Ping` mounts at
 * `/host/Ping`; the guard already matches reserved prefixes case-insensitively,
 * so a route must not rely on a mixed-case spelling to look unguarded.
 */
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
  private readonly routes = new Map<string, MountedRoute>();
  private readonly dynamicRoutes: MountedDynamicRoute[] = [];
  private readonly gates: ControllerGate[] = [];
  private readonly registeredControllers = new Set<unknown>();
  private readonly mountedControllers = new Map<unknown, MountedController>();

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
    // A route with `:param` or `*` segments is mounted as a compiled matcher so
    // a runtime feature can expose one dynamic path without a restart. Plain
    // paths keep the exact-match fast path.
    const dynamic = path.includes(":") || path.includes("*");
    const compiled = dynamic ? compileRoutePath(path) : undefined;
    const keys: string[] = [];
    for (const method of methods) {
      const key = `${method} ${path}`;
      if (compiled) {
        this.dynamicRoutes.push({
          key,
          method,
          path,
          regexp: compiled.regexp,
          keys: compiled.keys,
          pluginName,
          handler: descriptor.handler,
        });
      } else {
        this.routes.set(key, {
          key,
          method,
          path,
          pluginName,
          handler: descriptor.handler,
        });
      }
      keys.push(key);
    }
    log.debug(`Mounted plugin route "${path}"`, {
      plugin: pluginName,
      methods,
      dynamic,
    });
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      for (const key of keys) {
        const mounted = this.routes.get(key);
        if (mounted && mounted.pluginName === pluginName) {
          this.routes.delete(key);
        }
        for (let index = this.dynamicRoutes.length - 1; index >= 0; index -= 1) {
          const entry = this.dynamicRoutes[index];
          if (entry.key === key && entry.pluginName === pluginName) {
            this.dynamicRoutes.splice(index, 1);
          }
        }
      }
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
   * @return {function(): void} an idempotent no-op disposer.
   * @method
   */
  registerController(pluginName: string, controller: unknown): () => void {
    if (this.registeredControllers.has(controller)) return () => undefined;
    if (this.enabledOf(pluginName) === undefined) return () => undefined;
    const prefixes = controllerPrefixes(controller);
    if (!prefixes.length) return () => undefined;
    this.registeredControllers.add(controller);
    this.gates.push({
      pluginName,
      prefixes,
      routes: buildControllerRoutes(controller),
    });
    log.debug(`Gated plugin controller`, { plugin: pluginName, prefixes });
    return () => undefined;
  }

  mountController(
    pluginName: string,
    controller: unknown,
    options?: { always?: boolean }
  ): () => void {
    if (this.registeredControllers.has(controller)) return () => undefined;
    if (this.mountedControllers.has(controller)) {
      const existing = this.mountedControllers.get(controller)!;
      return () => {
        if (this.mountedControllers.get(controller) === existing) {
          this.mountedControllers.delete(controller);
        }
      };
    }
    const routes = buildControllerRoutes(controller);
    if (!routes.length) return () => undefined;
    const entry: MountedController = {
      pluginName,
      controller,
      routes,
      always: options?.always === true,
    };
    this.mountedControllers.set(controller, entry);
    log.debug(`Mounted plugin controller routes at runtime`, {
      plugin: pluginName,
      routes: routes.map((route) => `${route.method.toUpperCase()} ${route.path}`),
    });
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.mountedControllers.get(controller) === entry) {
        this.mountedControllers.delete(controller);
      }
      log.debug(`Unmounted plugin controller routes`, {
        plugin: pluginName,
        routes: routes.map((route) => `${route.method.toUpperCase()} ${route.path}`),
      });
    };
  }

  /**
   * @description Match a request against the dynamic route table
   * @summary Tries each compiled route in registration order, respecting the
   * `all` method and the `HEAD`-as-`GET` fallback, and decodes `:param`
   * captures into a params object (a malformed escape keeps the raw value).
   * @param {string} method - the lowercased request method.
   * @param {string} path - the normalized request path.
   * @return {object | undefined} the matched route with its params, or undefined.
   * @method
   * @memberOf PluginHttpRegistry
   */
  private findDynamicRoute(
    method: string,
    path: string
  ):
    | { route: MountedDynamicRoute; params: Record<string, string> }
    | undefined {
    for (const route of this.dynamicRoutes) {
      if (
        route.method !== "all" &&
        route.method !== method &&
        !(method === "head" && route.method === "get")
      ) {
        continue;
      }
      const match = route.regexp.exec(path);
      if (!match) continue;
      const params: Record<string, string> = {};
      route.keys.forEach((key, index) => {
        const raw = match[index + 1] ?? "";
        try {
          params[key] = decodeURIComponent(raw);
        } catch {
          params[key] = raw;
        }
      });
      return { route, params };
    }
    return undefined;
  }

  private findControllerRoute(
    method: string,
    path: string
  ):
    | {
        entry: MountedController;
        route: CompiledControllerRoute;
        params: Record<string, string>;
      }
    | undefined {
    for (const entry of this.mountedControllers.values()) {
      for (const route of entry.routes) {
        if (
          route.method !== "all" &&
          route.method !== method &&
          !(method === "head" && route.method === "get")
        ) {
          continue;
        }
        const match = route.regexp.exec(path);
        if (!match) continue;
        const params: Record<string, string> = {};
        route.keys.forEach((key, index) => {
          const raw = match[index + 1] ?? "";
          try {
            params[key] = decodeURIComponent(raw);
          } catch {
            params[key] = raw;
          }
        });
        return { entry, route, params };
      }
    }
    return undefined;
  }

  private serveController(
    entry: MountedController,
    route: CompiledControllerRoute,
    params: Record<string, string>,
    request: any,
    response: any,
    next: (error?: unknown) => void
  ): void {
    const run = async (): Promise<void> => {
      if (!entry.always && this.enabledOf(entry.pluginName) !== true) {
        this.notFound(response);
        return;
      }
      request.params = { ...(request.params ?? {}), ...params };
      const context = new DecafRequestContext(request);
      contextualizeRequestContext(context, request);
      const instance = instantiateController(entry.controller, context);
      const args = controllerArguments(
        entry.controller,
        route.handlerName,
        request,
        response,
        next
      );
      const result = instance[route.handlerName](...args);
      const value =
        result && typeof (result as Promise<unknown>).then === "function"
          ? await result
          : result;
      if (response.headersSent) return;
      if (route.hasResponseParam && !route.passthrough) return;
      const method = String(request?.method ?? route.method).toLowerCase();
      const status = route.method === "post" ? 201 : 200;
      response.status(status);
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
      .catch(next);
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
    const route = this.routes.get(`${method} ${path}`);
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

    // The REST guard intentionally exempts `/host` (and the stream guard owns
    // `/sse`/`/events`), so a plugin route mounted under one of those prefixes
    // would otherwise answer before Nest with no authentication. Authenticate
    // here as well: a plugin route never relies on a guard that skips its
    // prefix.
    //
    // A browser preflight (`OPTIONS` with no registered route) carries no auth
    // header and must fall through to CORS. An explicit plugin `options` route
    // is a real handler, not a preflight, so it must still authenticate.
    const preflight = method === "options" && !handled;
    if (
      !preflight &&
      this.authRequired(reserved) &&
      (handled || reserved) &&
      !this.authorized(request, reserved)
    ) {
      this.unauthorized(response);
      return;
    }

    if (route) {
      if (this.enabledOf(route.pluginName) === true) {
        try {
          const result = route.handler(request, response, next);
          if (result && typeof (result as Promise<void>).catch === "function") {
            (result as Promise<void>).catch(next);
          }
        } catch (error: unknown) {
          next(error);
        }
        return;
      }
      this.notFound(response);
      return;
    }

    if (dynamicMatch) {
      if (this.enabledOf(dynamicMatch.route.pluginName) === true) {
        request.params = { ...(request.params ?? {}), ...dynamicMatch.params };
        try {
          const result = dynamicMatch.route.handler(request, response, next);
          if (result && typeof (result as Promise<void>).catch === "function") {
            (result as Promise<void>).catch(next);
          }
        } catch (error: unknown) {
          next(error);
        }
        return;
      }
      this.notFound(response);
      return;
    }

    if (controllerMatch) {
      this.serveController(
        controllerMatch.entry,
        controllerMatch.route,
        controllerMatch.params,
        request,
        response,
        next
      );
      return;
    }

    for (const gate of this.gates) {
      if (!this.matchesGate(method, path, gate)) continue;
      // A gate only exists for a managed plugin, so anything other than a
      // live `enabled` state means the controller must answer 404: disabled,
      // or removed altogether.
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
    if (
      (this.auth.tokens ?? []).some(
        (token) => typeof token === "string" && token.trim().length > 0
      )
    ) {
      return true;
    }
    // The desktop secret protects the reserved host/stream surface. When it is
    // configured, a loopback bind must not leave a plugin route under `/host`
    // (or `/sse`/`/events`) open just because no bearer token is set.
    return reserved && (this.auth.desktopSecret ?? "").trim().length > 0;
  }

  private authorized(request: any, allowDesktopSecret: boolean): boolean {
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
