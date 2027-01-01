import "reflect-metadata";
import { RequestMethod } from "@nestjs/common";
import {
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
  SSE_METADATA,
} from "@nestjs/common/constants";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum";
import { invokeRuntimeController } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { HarnessError } from "../../shared/errors";

/**
 * @description Serialized metadata for one Nest controller route
 * @summary Captures the derived route id, owning plugin or built-in owner,
 * controller and handler names, HTTP method and path, declared path
 * parameters, whether the handler reads query/body/headers, whether it is an
 * SSE route, whether control may invoke it in-process, and its default HTTP
 * status code.
 * @interface ControllerRouteInfo
 * @category Server
 * @memberOf module:harness
 */
export interface ControllerRouteInfo {
  routeId: string;
  owner: string;
  controller: string;
  handler: string;
  method: string;
  path: string;
  params: string[];
  query: boolean;
  body: boolean;
  headers: boolean;
  sse: boolean;
  invokable: boolean;
  status: number;
}

interface RegisteredControllerRoute {
  info: ControllerRouteInfo;
  controller: any;
}

/**
 * @description Caller input for invoking one registered controller route
 * @summary Carries path parameter values, an optional query object, an optional
 * request body, and caller headers forwarded to the controller for
 * authorization and approval checks.
 * @interface ControllerRouteInvocation
 * @category Server
 * @memberOf module:harness
 */
export interface ControllerRouteInvocation {
  params?: Record<string, string | number>;
  query?: Record<string, unknown>;
  body?: unknown;
  headers?: Record<string, unknown>;
}


function asPathArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string");
  }
  return typeof value === "string" ? [value] : [];
}

function normalizePath(raw: string): string {
  const withoutQuery = raw.split("?")[0].split("#")[0] || "/";
  const withLeading = withoutQuery.startsWith("/")
    ? withoutQuery
    : `/${withoutQuery}`;
  return withLeading.length > 1
    ? withLeading.replace(/\/+$/, "") || "/"
    : withLeading;
}

function joinRoutePath(prefix: string, subPath: string): string {
  const left = normalizePath(prefix || "/").replace(/^\/+|\/+$/g, "");
  const right = normalizePath(subPath || "/").replace(/^\/+|\/+$/g, "");
  if (!left && !right) return "/";
  return normalizePath(`/${[left, right].filter(Boolean).join("/")}`);
}

function requestMethodName(value: unknown): string {
  const method = Number(value);
  if (!Number.isFinite(method) || method === RequestMethod.ALL) return "all";
  const name = RequestMethod[method];
  return typeof name === "string" ? name.toLowerCase() : "get";
}

function pathParamNames(path: string): string[] {
  return normalizePath(path)
    .split("/")
    .filter((segment) => segment.startsWith(":") && segment.length > 1)
    .map((segment) => segment.slice(1).replace(/\*$/, ""));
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

function compileControllerRoutes(
  owner: string,
  controller: any
): ControllerRouteInfo[] {
  if (typeof controller !== "function") return [];
  const controllerName = controller.name || "Controller";
  const declaredPrefixes = asPathArray(Reflect.getMetadata(PATH_METADATA, controller));
  const prefixes = declaredPrefixes.length ? declaredPrefixes : [""];
  const routes: ControllerRouteInfo[] = [];
  for (const handlerName of controllerMethodNames(controller)) {
    const handler = controller.prototype?.[handlerName];
    if (typeof handler !== "function") continue;
    const methodMetadata = Reflect.getMetadata(METHOD_METADATA, handler);
    if (methodMetadata === undefined) continue;
    const subPaths = asPathArray(Reflect.getMetadata(PATH_METADATA, handler));
    const argsMetadata =
      Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, handlerName) ?? {};
    const paramTypes = new Set<number>();
    for (const key of Object.keys(argsMetadata)) {
      const paramtype = Number(key.split(":")[0]);
      if (!Number.isFinite(paramtype)) continue;
      paramTypes.add(paramtype);
    }
    const sse = Boolean(Reflect.getMetadata(SSE_METADATA, handler));
    const method = requestMethodName(methodMetadata);
    const status: number =
      Reflect.getMetadata(HTTP_CODE_METADATA, handler) ??
      (method === "post" ? 201 : 200);
    for (const prefix of prefixes) {
      for (const subPath of subPaths.length ? subPaths : [""]) {
        const path = joinRoutePath(prefix, subPath);
        const routeId = `${owner}:${controllerName}:${handlerName}:${method.toUpperCase()}:${path}`;
        routes.push({
          routeId,
          owner,
          controller: controllerName,
          handler: handlerName,
          method: method.toUpperCase(),
          path,
          params: pathParamNames(path),
          query: paramTypes.has(RouteParamtypes.QUERY),
          body: paramTypes.has(RouteParamtypes.BODY) || paramTypes.has(RouteParamtypes.RAW_BODY),
          headers: paramTypes.has(RouteParamtypes.HEADERS),
          sse,
          invokable: !sse,
          status,
        });
      }
    }
  }
  return routes;
}

function fillPath(path: string, params: Record<string, string>): string {
  return normalizePath(path)
    .split("/")
    .map((segment) => {
      if (!segment.startsWith(":")) return segment;
      const key = segment.slice(1).replace(/\*$/, "");
      const value = params[key];
      return value === undefined ? "" : encodeURIComponent(value);
    })
    .join("/")
    .replace(/\/+/g, "/");
}

function queryString(query: Record<string, unknown>): string {
  const pairs: string[] = [];
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const entry of value) {
        pairs.push(
          `${encodeURIComponent(key)}=${encodeURIComponent(String(entry))}`
        );
      }
    } else if (typeof value === "object") {
      pairs.push(
        `${encodeURIComponent(key)}=${encodeURIComponent(JSON.stringify(value))}`
      );
    } else {
      pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
  }
  return pairs.length ? `?${pairs.join("&")}` : "";
}

function normalizeHeaders(
  raw: Record<string, unknown> | undefined
): Record<string, string | string[] | undefined> {
  const headers: Record<string, string | string[] | undefined> = {};
  for (const [key, value] of Object.entries(raw ?? {})) {
    const lower = key.toLowerCase();
    if (typeof value === "string") headers[lower] = value;
    else if (Array.isArray(value)) {
      headers[lower] = value
        .filter((entry): entry is string => typeof entry === "string");
    }
  }
  return headers;
}

/**
 * @description Registry of invokable Nest controller routes exposed through the control plane
 * @summary Tracks the harness core controllers and the plugin controllers registered through
 * `ctx.registerController`, derives their HTTP route metadata (method, path, path params and
 * declared query/body/header usage) from Nest decorators, and invokes a controller method
 * in-process through `invokeRuntimeController` with a synthetic request and the caller's
 * forwarded headers. It never invokes SSE or response-writing handlers. The host bootstrap
 * registers an instance under `harness-controller-routes` and wires the DI resolver.
 * @class ControllerRouteRegistry
 * @category Server
 * @memberOf module:harness
 */
export class ControllerRouteRegistry {
  private readonly routes = new Map<string, RegisteredControllerRoute>();
  private readonly listeners = new Set<(owner?: string) => void>();
  private resolver?: (token: any) => unknown;

  /**
   * Registers a controller class under an owner (the built-in owner or a plugin id).
   * @param {string} owner - owning plugin id or built-in owner.
   * @param {any} controller - the Nest controller class.
   * @return {function(): void} an idempotent disposer that removes the controller's routes.
   * @function register
   */
  register(owner: string, controller: any): () => void {
    const compiled = compileControllerRoutes(owner, controller);
    const ids = compiled.map((route) => route.routeId);
    for (const info of compiled) {
      this.routes.set(info.routeId, { info, controller });
    }
    if (ids.length) this.notify(owner);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      for (const id of ids) {
        if (this.routes.get(id)?.controller === controller) {
          this.routes.delete(id);
        }
      }
      this.notify(owner);
    };
  }

  /**
   * Lists known controller routes, optionally restricted to one owner.
   * @param {string} [owner] - optional owner filter.
   * @return {ControllerRouteInfo[]} route descriptors.
   * @function list
   */
  list(owner?: string): ControllerRouteInfo[] {
    return [...this.routes.values()]
      .filter((entry) => !owner || entry.info.owner === owner)
      .map((entry) => ({ ...entry.info, params: [...entry.info.params] }))
      .sort(
        (left, right) =>
          left.path.localeCompare(right.path) ||
          left.method.localeCompare(right.method) ||
          left.controller.localeCompare(right.controller)
      );
  }

  /**
   * Subscribes to route add/remove changes.
   * @param {function(string | undefined): void} listener - invoked with the changed owner.
   * @return {function(): void} an idempotent unsubscribe function.
   * @function onChange
   */
  onChange(listener: (owner?: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Installs the dependency resolver used to instantiate controllers.
   * @param {function(any): unknown} resolver - resolves a DI token to an instance.
   * @return {void}
   * @function setResolver
   */
  setResolver(resolver: (token: any) => unknown): void {
    this.resolver = resolver;
  }

  /**
   * Invokes one registered controller route in-process.
   * @param {string} routeId - the route id from {@link list}.
   * @param {ControllerRouteInvocation} [invocation={}] - path params, query, body and caller headers.
   * @return {Promise<unknown>} the controller method result.
   * @function invoke
   */
  async invoke(
    routeId: string,
    invocation: ControllerRouteInvocation = {}
  ): Promise<unknown> {
    const entry = this.routes.get(routeId);
    if (!entry) {
      throw new HarnessError(
        `Controller route "${routeId}" is unavailable`,
        "RouteNotFoundError",
        404
      );
    }
    if (!entry.info.invokable) {
      throw new HarnessError(
        `Controller route "${routeId}" cannot be invoked through control`,
        "RouteNotInvokableError",
        400
      );
    }
    const params: Record<string, string> = {};
    for (const name of entry.info.params) {
      const raw = invocation.params?.[name];
      if (raw === undefined || raw === null || String(raw).length === 0) {
        throw new HarnessError(
          `Controller route "${routeId}" requires path parameter "${name}"`,
          "ValidationError",
          400
        );
      }
      params[name] = String(raw);
    }
    const query: Record<string, unknown> =
      invocation.query && typeof invocation.query === "object"
        ? invocation.query
        : {};
    const headers = normalizeHeaders(invocation.headers);
    const path = fillPath(entry.info.path, params);
    const url = `${path}${queryString(query)}`;
    const request: Record<string, unknown> = {
      method: entry.info.method,
      url,
      originalUrl: url,
      path: entry.info.path,
      params,
      query,
      ...(invocation.body !== undefined ? { body: invocation.body } : {}),
      headers,
      ip: "127.0.0.1",
      hostname: "127.0.0.1",
      socket: { remoteAddress: "127.0.0.1" },
      get(name: string) {
        return headers[String(name).toLowerCase()];
      },
    };
    const responseHeaders: Record<string, unknown> = {};
    const response: Record<string, any> = {
      statusCode: entry.info.status,
      headersSent: false,
      writableEnded: false,
      body: undefined as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      setHeader(name: string, value: unknown) {
        responseHeaders[String(name).toLowerCase()] = value;
        return this;
      },
      set(name: string, value: unknown) {
        responseHeaders[String(name).toLowerCase()] = value;
        return this;
      },
      append(name: string, value: unknown) {
        responseHeaders[String(name).toLowerCase()] = value;
        return this;
      },
      getHeader(name: string) {
        return responseHeaders[String(name).toLowerCase()];
      },
      removeHeader(name: string) {
        delete responseHeaders[String(name).toLowerCase()];
      },
      header(name: unknown, value?: unknown) {
        if (typeof name === "string") {
          if (value === undefined) return responseHeaders[name.toLowerCase()];
          responseHeaders[name.toLowerCase()] = value;
        } else if (name && typeof name === "object") {
          for (const [key, entry] of Object.entries(name as Record<string, unknown>)) {
            responseHeaders[key.toLowerCase()] = entry;
          }
        }
        return this;
      },
      type(value: unknown) {
        responseHeaders["content-type"] = value;
        return this;
      },
      contentType(value: unknown) {
        responseHeaders["content-type"] = value;
        return this;
      },
      write(value?: unknown) {
        if (value !== undefined) {
          this.body = Buffer.isBuffer(value)
            ? Buffer.concat([Buffer.isBuffer(this.body) ? this.body : Buffer.alloc(0), value])
            : value;
        }
        return true;
      },
      end(value?: unknown) {
        if (value !== undefined) this.body = value;
        this.writableEnded = true;
        return this;
      },
      json(value: unknown) {
        this.body = value;
        this.headersSent = true;
        this.writableEnded = true;
        return this;
      },
      send(value: unknown) {
        this.body = value;
        this.headersSent = true;
        this.writableEnded = true;
        return this;
      },
      sendStatus(code: number) {
        this.statusCode = code;
        this.writableEnded = true;
        return this;
      },
      redirect(code: number | string, location?: string) {
        if (typeof code === "number") {
          this.statusCode = code;
          responseHeaders.location = location;
        } else {
          this.statusCode = 302;
          responseHeaders.location = code;
        }
        this.headersSent = true;
        this.writableEnded = true;
        return this;
      },
      sendFile(path: string) {
        responseHeaders["x-sent-file"] = path;
        this.headersSent = true;
        this.writableEnded = true;
        return this;
      },
      download(path: string) {
        responseHeaders["x-download-file"] = path;
        this.headersSent = true;
        this.writableEnded = true;
        return this;
      },
    };
    let nextError: unknown;
    const next = (error?: unknown): void => {
      if (error !== undefined && error !== null) nextError = error;
    };
    const resolver = (token: any): unknown => {
      if (this.resolver) {
        try {
          const resolved = this.resolver(token);
          if (resolved !== undefined) return resolved;
        } catch {
          // fall through to the service registry
        }
      }
      if (
        typeof token === "string" ||
        typeof token === "symbol" ||
        typeof token === "function"
      ) {
        try {
          return Service.get(token as any);
        } catch {
          return undefined;
        }
      }
      return undefined;
    };
    const result = await invokeRuntimeController({
      controller: entry.controller,
      handlerName: entry.info.handler,
      request,
      response,
      next,
      resolveDependency: resolver,
    });
    if (nextError !== undefined) throw nextError;
    if (result !== undefined) return result;
    return response.body;
  }

  private notify(owner?: string): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(owner);
      } catch {
        // listeners are best effort
      }
    }
  }
}
