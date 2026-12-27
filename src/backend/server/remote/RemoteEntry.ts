import "reflect-metadata";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { Duplex } from "node:stream";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  isRemoteEntryRequest,
  markRemoteEntry,
  remoteVisitorOf,
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { ConnectionType } from "../../../shared/updates";
import { HarnessError } from "../../../shared/errors";
import { withHarnessContext } from "../../core/context";
import {
  isFilesPreviewRequest,
  isGitPreviewRequest,
} from "../../plugins/PluginHttpRegistry";
import { serveStaticShell } from "../host/StaticShellService";
import {
  injectRemoteApi,
  remoteClientAvailable,
  resolveRemoteClientRoot,
} from "./client";
import { compressResponse } from "./compression";

/** Default time of silence before an SSE comment is written on an open stream. */
const DEFAULT_SSE_COMMENT_MS = 30_000;

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const FUNNEL_HEADER = "tailscale-funnel-request";

/**
 * @description The application of the same process the entry hands requests and upgrades to
 * @interface RemoteEntryApp
 * @category Server
 */
export interface RemoteEntryApp {
  /** Serves one HTTP request whose `url` already carries no `/api` prefix. */
  request(request: IncomingMessage, response: ServerResponse): void;
  /** Hands one upgrade to the updates door of the application. */
  upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void;
}

/**
 * @description What the remote entry needs to open a second listener
 * @interface RemoteEntryOptions
 * @category Server
 */
export interface RemoteEntryOptions {
  /** Port on `127.0.0.1`; `0` picks a free one. */
  readonly port?: number;
  /** Addresses the `Host` header may name right now (hostname, or hostname:port). */
  readonly hosts: () => readonly string[];
  /** Decides whether the request carries a valid device; `undefined` means it does not. */
  readonly admit: (request: IncomingMessage) => Promise<RemoteVisitor | undefined>;
  /**
   * Answers a request without an admitted visitor (the sign-in page and its
   * routes). Return `true` (or end the response) when it answered; otherwise the
   * entry answers `401` itself.
   */
  readonly answer?: (
    request: IncomingMessage,
    response: ServerResponse
  ) => Promise<boolean | void> | boolean | void;
  /** Folder of the built client page; defaults to `build/client/browser`. */
  readonly clientRoot?: string;
  /** Time of silence before an SSE comment; tests lower it. */
  readonly sseCommentMs?: number;
  /** Connection type forced in the page served by this entry (temporary Cloudflare address). */
  readonly connection?: ConnectionType;
  /** Application to forward to; defaults to the one attached to the service. */
  readonly app?: RemoteEntryApp;
}

/**
 * @description Handle of one open remote entry
 * @interface RemoteEntryHandle
 * @category Server
 */
export interface RemoteEntryHandle {
  /** The port the listener really bound, also when `0` was asked. */
  readonly port: number;
  /** Ends every open request, stream and WebSocket of one admitted device within 1 s. */
  disconnect(visitorId: string): void;
  /** Stops the listener and ends its open connections. */
  close(): Promise<void>;
}

interface Tracked {
  readonly visitorId?: string;
  /** The response of an HTTP request, when one is being forwarded. */
  readonly response?: ServerResponse;
  readonly destroy: () => void;
}

/** The response of the request whose handler runs now, if it came through the entry. */
const currentResponse = new AsyncLocalStorage<ServerResponse>();

/**
 * Keep the response of the request that is revoking or closing the entry until
 * it has been written; every other open connection is ended at once. The
 * deferred socket closes with the response (`Connection: close`).
 */
function postponed(entry: Tracked, active: ServerResponse | undefined): boolean {
  const response = entry.response;
  if (!response || response !== active || response.headersSent || response.writableEnded) return false;
  try {
    response.setHeader("connection", "close");
  } catch {
    // headers already left; it will finish on its own
  }
  return true;
}

function canonicalHost(value: string): string {
  const host = value.trim().toLowerCase();
  if (host.endsWith(":443")) return host.slice(0, -4);
  if (host.endsWith(":80")) return host.slice(0, -3);
  return host;
}

function hostMatches(request: IncomingMessage, hosts: readonly string[]): boolean {
  const raw = request.headers.host;
  if (typeof raw !== "string" || raw.trim().length === 0) return false;
  const wanted = canonicalHost(raw);
  return hosts.some((entry) => canonicalHost(entry) === wanted);
}

function originMatches(request: IncomingMessage): boolean {
  const host = request.headers.host;
  const origin = request.headers.origin;
  if (typeof host !== "string" || host.trim().length === 0) return false;
  if (typeof origin !== "string" || origin.trim().length === 0) return false;
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    return canonicalHost(url.host) === canonicalHost(host);
  } catch {
    return false;
  }
}

function isApiPath(path: string): boolean {
  return path === "/api" || path.startsWith("/api/");
}

function stripApiPrefix(rawUrl: string): string {
  const match = /^\/api(?=\/|\?|$)/.exec(rawUrl);
  if (!match) return rawUrl;
  const rest = rawUrl.slice(match[0].length);
  return rest.length === 0 ? "/" : rest.startsWith("?") ? `/${rest}` : rest;
}

function pathOf(rawUrl: string | undefined): string {
  return (rawUrl ?? "/").split("?", 1)[0];
}

function previewPathWithoutApi(rawUrl: string | undefined, method: string): string | undefined {
  if (!/^(GET|HEAD)$/i.test(method)) return undefined;
  const path = pathOf(rawUrl);
  if (!isApiPath(path)) return undefined;
  const stripped = stripApiPrefix(rawUrl ?? "/");
  return isFilesPreviewRequest(method, stripped) || isGitPreviewRequest(method, stripped)
    ? stripped
    : undefined;
}

function isNavigation(request: IncomingMessage, path: string): boolean {
  const method = (request.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") return false;
  if (isApiPath(path)) return false;
  return true;
}

function sendJson(
  response: ServerResponse,
  status: number,
  message: string,
  error: string
): void {
  if (response.writableEnded || response.headersSent) {
    if (!response.writableEnded) response.end();
    return;
  }
  const body = JSON.stringify({ statusCode: status, message, error });
  response.statusCode = status;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("content-length", String(Buffer.byteLength(body, "utf8")));
  response.end(body);
}

function sendSignInRequired(response: ServerResponse): void {
  if (response.writableEnded || response.headersSent) {
    if (!response.writableEnded) response.end();
    return;
  }
  const body =
    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Sign in</title></head><body><h1>Sign in required</h1><p>This device is not signed in to the harness.</p></body></html>";
  response.statusCode = 401;
  response.setHeader("content-type", "text/html; charset=utf-8");
  response.setHeader("cache-control", "no-store");
  response.setHeader("content-length", String(Buffer.byteLength(body, "utf8")));
  response.end(body);
}

function refuseUpgrade(socket: Duplex, status: string): void {
  socket.once("finish", () => socket.destroy());
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

/**
 * The Cache-Control an answer of the entry may leave with: one with
 * `private`, `no-store` or `no-cache` stays as it is; `public` becomes
 * `private`; an absent value becomes `private, no-cache`; any other value is
 * kept with `private`.
 */
function privateCacheValue(value: unknown): string {
  const raw = (Array.isArray(value) ? value.join(", ") : String(value ?? "")).trim();
  const tokens = raw
    .toLowerCase()
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean);
  if (tokens.some((token) => token === "private" || token === "no-store" || token === "no-cache")) {
    return raw;
  }
  if (!raw) return "private, no-cache";
  if (tokens.includes("public")) {
    return raw
      .split(",")
      .map((part) => (part.trim().toLowerCase() === "public" ? "private" : part.trim()))
      .join(", ");
  }
  return `private, ${raw}`;
}

/**
 * The Content-Security-Policy an answer of the entry leaves with: it keeps
 * what the application set and always forbids another site framing it; own
 * same-origin previews stay allowed (`frame-ancestors 'self'`).
 */
function frameAncestorsSelf(value: unknown): string {
  const raw = (Array.isArray(value) ? value.join("; ") : String(value ?? "")).trim();
  const parts = raw
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/^frame-ancestors(\s|$)/i.test(part));
  parts.push("frame-ancestors 'self'");
  return parts.join("; ");
}

/**
 * One place, where the headers of an entry answer leave: no answer may be
 * cached by a public proxy outside this computer, and no answer may be shown
 * in a frame of another site (`frame-ancestors 'self'` and `X-Frame-Options:
 * SAMEORIGIN`; the application's own previews use iframes of the same origin).
 */
function forwardedScheme(request: IncomingMessage): "http" | "https" | undefined {
  const visitor = request.headers["cf-visitor"];
  if (typeof visitor === "string" && visitor.trim().length) {
    try {
      const parsed = JSON.parse(visitor) as { scheme?: unknown };
      if (parsed?.scheme === "http" || parsed?.scheme === "https") return parsed.scheme;
    } catch {
      // ignore malformed cf-visitor
    }
  }
  const raw = request.headers["x-forwarded-proto"];
  const proto = (Array.isArray(raw) ? raw[0] : raw ?? "").split(",", 1)[0].trim().toLowerCase();
  if (proto === "http" || proto === "https") return proto;
  return undefined;
}

function installEntryHeaders(response: ServerResponse, request?: IncomingMessage): void {
  const original = response.writeHead.bind(response);
  response.writeHead = ((...args: any[]): any => {
    let headersIndex = -1;
    if (args[1] && typeof args[1] === "object") headersIndex = 1;
    else if (args[2] && typeof args[2] === "object") headersIndex = 2;
    const headers =
      headersIndex >= 0 ? { ...(args[headersIndex] as Record<string, unknown>) } : undefined;
    const set = (name: string, value: string): void => {
      if (!headers) {
        response.setHeader(name, value);
        return;
      }
      const key = Object.keys(headers).find((entry) => entry.toLowerCase() === name);
      if (key) headers[key] = value;
      else headers[name] = value;
    };
    const current = (name: string): unknown =>
      Object.keys(headers ?? {}).find((entry) => entry.toLowerCase() === name) !== undefined
        ? headers![Object.keys(headers!).find((entry) => entry.toLowerCase() === name)!]
        : response.getHeader(name);
    set("cache-control", privateCacheValue(current("cache-control")));
    set("content-security-policy", frameAncestorsSelf(current("content-security-policy")));
    set("x-frame-options", "SAMEORIGIN");
    if (!request || forwardedScheme(request) !== "http") {
      set("strict-transport-security", "max-age=31536000");
    }
    if (headers && headersIndex >= 0) args[headersIndex] = headers;
    return (original as (...call: any[]) => any)(...args);
  }) as typeof response.writeHead;
}

/**
 * @description Writes an SSE comment after a period of silence, between whole events
 * @summary An event stream passes through the entry; when a stream stays silent for
 * `intervalMs` the entry writes one comment line, never inside an event that is
 * still half written.
 */
function guardSse(response: ServerResponse, intervalMs: number): () => void {
  const res = response as ServerResponse & {
    writeHead: (...args: any[]) => any;
    flushHeaders?: () => void;
    write: (...args: any[]) => any;
    end: (...args: any[]) => any;
  };
  const originalWriteHead = res.writeHead.bind(res);
  const originalFlush = res.flushHeaders?.bind(res);
  const originalWrite = res.write.bind(res);
  const originalEnd = res.end.bind(res);
  let streaming = false;
  let atBoundary = true;
  let due = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const clear = (): void => {
    if (timer) clearTimeout(timer);
    timer = undefined;
  };
  const armed = (): void => {
    clear();
    if (!streaming || res.writableEnded || res.destroyed) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!streaming || res.writableEnded || res.destroyed) return;
      if (atBoundary) {
        originalWrite(": keep-alive\n\n");
        armed();
      } else {
        due = true;
      }
    }, intervalMs);
    timer.unref?.();
  };
  const contentType = (): string => {
    const value = res.getHeader?.("content-type");
    return Array.isArray(value) ? value.join(",") : String(value ?? "");
  };
  const begin = (declared?: unknown): void => {
    if (streaming) return;
    let type = contentType();
    if (!type && declared && typeof declared === "object") {
      for (const [name, value] of Object.entries(declared as Record<string, unknown>)) {
        if (name.toLowerCase() === "content-type") type = String(value ?? "");
      }
    }
    if (type.toLowerCase().includes("text/event-stream")) {
      streaming = true;
      atBoundary = true;
      armed();
    }
  };
  const track = (chunk: unknown): void => {
    const text = Buffer.isBuffer(chunk)
      ? chunk.toString("utf8")
      : typeof chunk === "string"
        ? chunk
        : "";
    if (!text.length) return;
    atBoundary = /\n\n$/.test(text) || /\r\n\r\n$/.test(text);
  };

  res.writeHead = ((...args: any[]): any => {
    const declared = args.find((arg) => arg && typeof arg === "object");
    const result = originalWriteHead(...args);
    begin(declared);
    return result;
  }) as typeof res.writeHead;
  if (originalFlush) {
    res.flushHeaders = ((): void => {
      originalFlush();
      begin();
    }) as () => void;
  }
  res.write = ((chunk: unknown, ...rest: any[]): boolean => {
    begin();
    const result = originalWrite(chunk, ...rest);
    track(chunk);
    if (due && atBoundary) {
      due = false;
      originalWrite(": keep-alive\n\n");
    }
    if (streaming) armed();
    return result;
  }) as typeof res.write;
  res.end = ((...args: any[]): any => {
    clear();
    return originalEnd(...args);
  }) as typeof res.end;
  res.once("close", clear);
  return clear;
}

function listenOn(
  server: Server,
  port: number
): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException): void => {
      server.removeListener("listening", onListening);
      if (error.code === "EADDRINUSE") {
        reject(
          new HarnessError(
            `The remote entry port ${port} is already in use`,
            "RemotePortInUseError",
            409
          )
        );
        return;
      }
      reject(
        new HarnessError(
          `The remote entry could not listen on port ${port}: ${error.message}`,
          "RemoteEntryError"
        )
      );
    };
    const onListening = (): void => {
      server.removeListener("error", onError);
      const address = server.address();
      resolve(address && typeof address === "object" ? address.port : port);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, "127.0.0.1");
  });
}

/**
 * @description The only way in from outside: a second listener on `127.0.0.1`
 * @summary Every request that arrives by this door is known to be from outside by
 * the listener it used, never by a header. The entry judges `Host`, the `Origin`
 * of writes and upgrades, refuses funnel requests, asks `admit` for the visitor
 * and hands admitted requests to the application of the same process: `/api/*`
 * without the prefix, every other path served from the built page. A whole text,
 * JSON or script answer of 1 KiB or more goes out compressed (`compressResponse`);
 * streams pass as they are. It replaces
 * `remoteAddress` of each socket with `remote`, so no rule reads it as this
 * computer, and closes the connections of a device when `disconnect` is called.
 * @class RemoteEntry
 * @category Server
 */
@service("harness-remote-entry")
export class RemoteEntry extends Service {
  private app?: RemoteEntryApp;
  private readonly openHandles = new Set<RemoteEntryHandle>();

  constructor() {
    super();
  }

  /**
   * @description Tell the entry where the application of this process is
   * @param {RemoteEntryApp} app the application handlers.
   * @return {void}
   * @method
   */
  attach(app: RemoteEntryApp): void {
    this.app = app;
  }

  /**
   * @description Open the remote entry listener
   * @param {RemoteEntryOptions} options what the entry needs to admit and answer.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<RemoteEntryHandle>} the bound port and the controls of the entry.
   * @throws {HarnessError} `RemotePortInUseError` (409) when the port is taken.
   * @method
   */
  async open(
    options: RemoteEntryOptions,
    ...args: MaybeContextualArg<any>[]
  ): Promise<RemoteEntryHandle> {
    const { log: entryLog } = this.logCtx(withHarnessContext(args), this.open);
    const currentApp = (): RemoteEntryApp | undefined => options.app ?? this.app;
    const clientRoot = options.clientRoot ?? resolveRemoteClientRoot();
    const commentMs = options.sseCommentMs ?? DEFAULT_SSE_COMMENT_MS;
    const tracked = new Set<Tracked>();
    // The compressed files of the built page, the same for every device, by ETag.
    const compressedPage = new Map<string, Buffer>();

    const track = (entry: Tracked): (() => void) => {
      tracked.add(entry);
      let done = false;
      return () => {
        if (done) return;
        done = true;
        tracked.delete(entry);
      };
    };

    const judge = async (
      request: IncomingMessage
    ): Promise<{ visitor?: RemoteVisitor } | { refuse: number }> => {
      if (request.headers[FUNNEL_HEADER] !== undefined) return { refuse: 403 };
      if (!hostMatches(request, options.hosts())) return { refuse: 403 };
      const method = (request.method ?? "GET").toUpperCase();
      if ((WRITE_METHODS.has(method) || request.headers.upgrade) && !originMatches(request)) {
        return { refuse: 403 };
      }
      let visitor: RemoteVisitor | undefined;
      try {
        visitor = await options.admit(request);
      } catch {
        visitor = undefined;
      }
      return visitor ? { visitor } : {};
    };

    const servePage = async (
      request: IncomingMessage,
      response: ServerResponse,
      requestPath: string
    ): Promise<void> => {
      if (!remoteClientAvailable(clientRoot)) {
        sendJson(
          response,
          503,
          "The built client page is missing; run npm run build:client",
          "Service Unavailable"
        );
        return;
      }
      try {
        const served = await serveStaticShell(
          {
            requestPath,
            method: request.method,
            ifNoneMatch:
              typeof request.headers["if-none-match"] === "string"
                ? request.headers["if-none-match"]
                : undefined,
          },
          { root: clientRoot, indexFile: "index.html" }
        );
        response.statusCode = served.status;
        for (const [name, value] of Object.entries(served.headers)) {
          if (served.body === undefined && name === "content-length") continue;
          response.setHeader(name, value);
        }
        const isHtml = (served.headers["content-type"] ?? "").includes("text/html");
        // index.html is written anew for each answer, so its compressed form is not kept.
        compressResponse(request, response, isHtml ? undefined : compressedPage);
        if (served.body !== undefined && isHtml) {
          const body = Buffer.from(
            injectRemoteApi(served.body.toString("utf8"), options.connection ? { connection: options.connection } : {}),
            "utf8"
          );
          response.setHeader("content-length", String(body.byteLength));
          response.end(body);
          return;
        }
        response.end(served.body);
      } catch (error) {
        const status = (error as { status?: number })?.status;
        sendJson(
          response,
          status === 403 ? 403 : 400,
          (error as Error)?.message ?? "The page could not be served",
          status === 403 ? "Forbidden" : "Bad Request"
        );
      }
    };

    const forwardRequest = (
      request: IncomingMessage,
      response: ServerResponse,
      visitorId?: string
    ): void => {
      const app = currentApp();
      if (!app) {
        sendJson(response, 503, "The remote entry is not attached yet", "Service Unavailable");
        return;
      }
      // Order matters: compression wraps `writeHead`, `write` and `end` first, then the SSE guard wraps
      // over it. A comment of a silent stream goes through `write`, which compression
      // never changes, and the guard clears its timer before compression sees `end`.
      compressResponse(request, response);
      const clearSse = guardSse(response, commentMs);
      response.once("close", clearSse);
      const untrack = track({
        ...(visitorId !== undefined ? { visitorId } : {}),
        response,
        destroy: () => {
          response.destroy();
          request.destroy();
        },
      });
      response.once("close", untrack);
      response.once("finish", untrack);
      currentResponse.run(response, () => app.request(request, response));
    };

    const handler = async (
      request: IncomingMessage,
      response: ServerResponse
    ): Promise<void> => {
      const rawUrl = request.url ?? "/";
      const path = pathOf(rawUrl);
      const verdict = await judge(request);
      if ("refuse" in verdict) {
        sendJson(response, verdict.refuse, "Forbidden", "Forbidden");
        return;
      }
      if (forwardedScheme(request) === "http") {
        response.statusCode = 308;
        response.setHeader("location", `https://${String(request.headers.host ?? "")}${rawUrl}`);
        response.setHeader("connection", "close");
        response.setHeader("content-length", "0");
        response.end();
        return;
      }
      if (!verdict.visitor && !request.complete) {
        // Close a request without a device even when its body never finishes: the
        // socket timeout alone does not close a connection whose answer already ended.
        const closeTimer = setTimeout(() => {
          try {
            request.destroy();
          } catch {
            // already gone
          }
          try {
            response.destroy();
          } catch {
            // already gone
          }
        }, 3_000);
        closeTimer.unref?.();
        const clearClose = (): void => clearTimeout(closeTimer);
        request.once("end", clearClose);
        request.socket?.once("close", clearClose);
        request.once("aborted", clearClose);
      }
      const signInPath = path === "/sign-in" || path.startsWith("/sign-in/");
      if (signInPath && options.answer) {
        if (verdict.visitor) withRemoteVisitor(request.headers, verdict.visitor);
        markRemoteEntry(request.headers);
        try {
          const answered = await options.answer(request, response);
          if (answered || response.writableEnded) return;
        } catch {
          sendJson(response, 401, "Sign in required", "Unauthorized");
          return;
        }
      }
      if (verdict.visitor) {
        const visitor = verdict.visitor;
        withRemoteVisitor(request.headers, visitor);
        markRemoteEntry(request.headers);
        if (isApiPath(path)) {
          request.url = stripApiPrefix(rawUrl);
          forwardRequest(request, response, visitor.id);
        } else {
          const untrack = track({
            visitorId: visitor.id,
            destroy: () => response.destroy(),
          });
          response.once("close", untrack);
          response.once("finish", untrack);
          await servePage(request, response, rawUrl);
        }
        return;
      }
      markRemoteEntry(request.headers);
      if (options.answer) {
        try {
          const answered = await options.answer(request, response);
          if (answered || response.writableEnded) return;
        } catch {
          sendJson(response, 401, "Sign in required", "Unauthorized");
          return;
        }
      }
      const preview = previewPathWithoutApi(rawUrl, (request.method ?? "GET").toUpperCase());
      if (preview !== undefined) {
        request.url = stripApiPrefix(rawUrl);
        forwardRequest(request, response);
        return;
      }
      if (isNavigation(request, path)) {
        sendSignInRequired(response);
        return;
      }
      sendJson(response, 401, "Sign in required", "Unauthorized");
    };

    const upgradeHandler = async (
      request: IncomingMessage,
      socket: Duplex,
      head: Buffer
    ): Promise<void> => {
      socket.on("error", () => socket.destroy());
      const verdict = await judge(request);
      if ("refuse" in verdict) {
        refuseUpgrade(socket, "403 Forbidden");
        return;
      }
      if (!verdict.visitor) {
        refuseUpgrade(socket, "401 Unauthorized");
        return;
      }
      const visitor = verdict.visitor;
      withRemoteVisitor(request.headers, visitor);
      markRemoteEntry(request.headers);
      if (isApiPath(pathOf(request.url))) {
        request.url = stripApiPrefix(request.url ?? "/");
      }
      const app = currentApp();
      if (!app) {
        refuseUpgrade(socket, "503 Service Unavailable");
        return;
      }
      const untrack = track({
        visitorId: visitor.id,
        destroy: () => socket.destroy(),
      });
      socket.once("close", untrack);
      app.upgrade(request, socket, head);
    };

    const server = createServer((request, response) => {
      installEntryHeaders(response, request);
      void handler(request, response).catch((error: unknown) => {
        entryLog.error(`Remote entry request failed: ${(error as Error)?.message ?? String(error)}`);
        sendJson(response, 500, "The remote entry failed", "Internal Server Error");
      });
    });
    server.on("connection", (socket) => {
      Object.defineProperty(socket, "remoteAddress", {
        value: "remote",
        configurable: true,
        writable: true,
        enumerable: true,
      });
    });
    server.on("upgrade", (request, socket, head) => {
      void upgradeHandler(request, socket, head).catch(() => {
        socket.destroy();
      });
    });
    server.on("clientError", (_error, socket) => {
      socket.destroy();
    });
    // Long-lived event streams never hit the request timeout of Node.
    server.requestTimeout = 0;
    server.headersTimeout = 60_000;
    server.keepAliveTimeout = 65_000;

    const port = await listenOn(server, options.port ?? 0);
    let closed = false;

    const handle: RemoteEntryHandle = {
      port,
      disconnect: (visitorId: string): void => {
        const active = currentResponse.getStore();
        for (const entry of [...tracked]) {
          if (entry.visitorId !== visitorId) continue;
          if (postponed(entry, active)) continue;
          tracked.delete(entry);
          try {
            entry.destroy();
          } catch {
            // already gone
          }
        }
      },
      close: (): Promise<void> => {
        if (closed) return Promise.resolve();
        closed = true;
        this.openHandles.delete(handle);
        compressedPage.clear();
        const active = currentResponse.getStore();
        let deferred = false;
        for (const entry of [...tracked]) {
          if (postponed(entry, active)) {
            deferred = true;
            continue;
          }
          tracked.delete(entry);
          try {
            entry.destroy();
          } catch {
            // already gone
          }
        }
        return new Promise<void>((resolve) => {
          let done = false;
          const finish = (): void => {
            if (done) return;
            done = true;
            resolve();
          };
          if (deferred) {
            // Let the response of the request that closed the door finish first.
            server.closeIdleConnections?.();
            server.close(finish);
            finish();
            return;
          }
          server.closeAllConnections?.();
          server.close(finish);
        });
      },
    };
    this.openHandles.add(handle);
    entryLog.info("Remote entry listening on 127.0.0.1", { port });
    return handle;
  }

  /**
   * @description Close every remote entry opened by this service
   * @return {Promise<void>} resolves when all listeners closed.
   * @method
   */
  async closeAll(): Promise<void> {
    for (const handle of [...this.openHandles]) {
      await handle.close();
    }
  }

  /**
   * @description Whether a request was judged by the remote entry (with or without an admitted visitor)
   * @param {IncomingMessage | { headers?: Record<string | symbol, unknown> }} request the request.
   * @return {boolean} true when the entry forwarded it.
   * @method
   */
  forwardedByEntry(request: {
    headers?: Record<string | symbol, unknown>;
  }): boolean {
    return isRemoteEntryRequest(request) || remoteVisitorOf(request) !== undefined;
  }
}
