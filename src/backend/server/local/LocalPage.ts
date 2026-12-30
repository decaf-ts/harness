import "reflect-metadata";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { Duplex } from "node:stream";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import { withHarnessContext } from "../../core/context";
import {
  installFrameHeaders,
  isApiPath,
  resolveRemoteClientRoot,
  serveClientPage,
  stripApiPrefix,
} from "../remote/client";

/**
 * @description First port of the local page range
 * @const LOCAL_PAGE_FIRST_PORT
 * @category Server
 */
export const LOCAL_PAGE_FIRST_PORT = 17480;

/**
 * @description Last port of the local page range
 * @const LOCAL_PAGE_LAST_PORT
 * @category Server
 */
export const LOCAL_PAGE_LAST_PORT = 17489;

/**
 * @description The ports the local page tries, in order
 * @summary The page keeps its address between starts so the browser keeps
 * the look and the drafts of that origin; the port travels in `Host` and
 * `Origin`, which the page judges against the one it really bound.
 * @const LOCAL_PAGE_PORTS
 * @category Server
 */
export const LOCAL_PAGE_PORTS: readonly number[] = Object.freeze(
  Array.from(
    { length: LOCAL_PAGE_LAST_PORT - LOCAL_PAGE_FIRST_PORT + 1 },
    (_, index) => LOCAL_PAGE_FIRST_PORT + index
  )
);

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * @description The application of the same process the local page hands requests and upgrades to
 * @interface LocalPageApp
 * @category Server
 */
export interface LocalPageApp {
  /** Serves one HTTP request whose `url` already carries no `/api` prefix. */
  request(request: IncomingMessage, response: ServerResponse): void;
  /** Hands one upgrade to the updates door of the application. */
  upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void;
}

/**
 * @description What the local page needs to open its listener
 * @interface LocalPageOptions
 * @category Server
 */
export interface LocalPageOptions {
  /** Folder of the built client page; defaults to the configured client root. */
  readonly clientRoot?: string;
  /** Ports to try, in order; defaults to {@link LOCAL_PAGE_PORTS}. */
  readonly ports?: readonly number[];
  /** Application to forward to; defaults to the one attached to the service. */
  readonly app?: LocalPageApp;
}

/**
 * @description Handle of one open local page
 * @interface LocalPageHandle
 * @category Server
 */
export interface LocalPageHandle {
  /** The port the listener bound. */
  readonly port: number;
  /** Stops the listener and ends its open connections. */
  close(): Promise<void>;
}

interface ParsedAuthority {
  readonly hostname: string;
  readonly port?: string;
}

function parseAuthority(raw: string): ParsedAuthority | undefined {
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

function hostAllowed(request: IncomingMessage): boolean {
  const raw = request.headers.host;
  const parsed = typeof raw === "string" ? parseAuthority(raw) : undefined;
  if (!parsed) return false;
  if (!isLoopbackHostname(parsed.hostname)) return false;
  const localPort = request.socket.localPort;
  if (parsed.port !== undefined) return Number(parsed.port) === localPort;
  return localPort === 80;
}

function originAllowed(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (typeof origin !== "string" || origin.length === 0) return true;
  const host = request.headers.host;
  if (typeof host !== "string" || host.trim().length === 0) return false;
  try {
    const url = new URL(origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!isLoopbackHostname(hostname)) return false;
    const originPort = Number(url.port || (url.protocol === "https:" ? 443 : 80));
    return originPort === request.socket.localPort;
  } catch {
    return false;
  }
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

function refuseUpgrade(socket: Duplex, status: string): void {
  socket.once("finish", () => socket.destroy());
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function listenOn(server: Server, port: number): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException): void => {
      server.removeListener("listening", onListening);
      reject(error);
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
 * @description The local page of the desktop app
 * @summary Listens on `127.0.0.1` on the first free port of the range
 * 17480 to 17489 and serves the built client page from the functions of
 * `remote/client.ts` with `HARNESS_DESKTOP` true. Every `/api/<path>` request,
 * stream and WebSocket upgrade goes to the application of the same process
 * with the `/api` prefix taken out, as a request of this computer. The
 * `Host` must be a loopback name with the port the socket bound; a write or
 * an upgrade whose `Origin` is another site is `403`; no `Origin` is
 * accepted. Every answer leaves with the anti-framing headers of
 * `installFrameHeaders` (`frame-ancestors 'self'` and `X-Frame-Options:
 * SAMEORIGIN`), so another site cannot frame the page or the API. It hands the
 * request straight to the application, so the host guard compares the `Host`
 * port with the socket port and sees the one it bound.
 * @class LocalPage
 * @category Server
 */
@service("harness-local-page")
export class LocalPage extends Service {
  private app?: LocalPageApp;
  private readonly openHandles = new Set<LocalPageHandle>();

  constructor() {
    super();
  }

  /**
   * @description Tell the local page where the application of this process is
   * @param {LocalPageApp} app the application handlers.
   * @return {void}
   * @method
   */
  attach(app: LocalPageApp): void {
    this.app = app;
  }

  /**
   * @description Open the local page listener on the first free port of the range
   * @param {LocalPageOptions} [options] what the page needs to serve.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<LocalPageHandle>} the bound port and the close control.
   * @throws {HarnessError} `LocalPagePortError` when every port of the range is busy.
   * @method
   */
  async open(
    options: LocalPageOptions = {},
    ...args: MaybeContextualArg<any>[]
  ): Promise<LocalPageHandle> {
    const { log: pageLog } = this.logCtx(withHarnessContext(args), this.open);
    const currentApp = (): LocalPageApp | undefined => options.app ?? this.app;
    const clientRoot = options.clientRoot ?? resolveRemoteClientRoot();
    const ports = options.ports?.length ? options.ports : LOCAL_PAGE_PORTS;
    const sockets = new Set<Duplex>();

    const handler = async (
      request: IncomingMessage,
      response: ServerResponse
    ): Promise<void> => {
      const rawUrl = request.url ?? "/";
      const path = rawUrl.split("?", 1)[0];
      if (!hostAllowed(request)) {
        sendJson(response, 403, "Forbidden", "Forbidden");
        return;
      }
      const method = (request.method ?? "GET").toUpperCase();
      if (WRITE_METHODS.has(method) && !originAllowed(request)) {
        sendJson(response, 403, "Forbidden", "Forbidden");
        return;
      }
      const app = currentApp();
      if (isApiPath(path)) {
        if (!app) {
          sendJson(response, 503, "The local page is not attached yet", "Service Unavailable");
          return;
        }
        request.url = stripApiPrefix(rawUrl);
        app.request(request, response);
        return;
      }
      await serveClientPage({
        request,
        response,
        clientRoot,
        requestPath: rawUrl,
        desktop: true,
      });
    };

    const upgradeHandler = (
      request: IncomingMessage,
      socket: Duplex,
      head: Buffer
    ): void => {
      socket.on("error", () => socket.destroy());
      if (!hostAllowed(request) || !originAllowed(request)) {
        refuseUpgrade(socket, "403 Forbidden");
        return;
      }
      const path = (request.url ?? "/").split("?", 1)[0];
      if (!isApiPath(path)) {
        refuseUpgrade(socket, "404 Not Found");
        return;
      }
      const app = currentApp();
      if (!app) {
        refuseUpgrade(socket, "503 Service Unavailable");
        return;
      }
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
      request.url = stripApiPrefix(request.url ?? "/");
      app.upgrade(request, socket, head);
    };

    const server = createServer((request, response) => {
      installFrameHeaders(response);
      void handler(request, response).catch((error: unknown) => {
        pageLog?.error(`Local page request failed: ${(error as Error)?.message ?? String(error)}`);
        sendJson(response, 500, "The local page failed", "Internal Server Error");
      });
    });
    server.on("connection", (socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
    });
    server.on("upgrade", upgradeHandler);
    server.on("clientError", (_error, socket) => {
      socket.destroy();
    });
    server.requestTimeout = 0;
    server.headersTimeout = 60_000;
    server.keepAliveTimeout = 65_000;

    let bound = 0;
    for (const port of ports) {
      try {
        bound = await listenOn(server, port);
        break;
      } catch (error: unknown) {
        const code = (error as NodeJS.ErrnoException)?.code;
        if (code === "EADDRINUSE" || code === "EACCES") continue;
        throw new HarnessError(
          `The local page could not listen on port ${port}: ${(error as Error)?.message ?? String(error)}`,
          "LocalPageError"
        );
      }
    }
    if (bound === 0) {
      throw new HarnessError(
        `The local page could not find a free port between ${ports[0]} and ${ports[ports.length - 1]}`,
        "LocalPagePortError",
        503
      );
    }

    let closed = false;
    const handle: LocalPageHandle = {
      port: bound,
      close: (): Promise<void> => {
        if (closed) return Promise.resolve();
        closed = true;
        this.openHandles.delete(handle);
        for (const socket of [...sockets]) {
          try {
            socket.destroy();
          } catch {
            // already gone
          }
        }
        sockets.clear();
        return new Promise<void>((resolve) => {
          server.closeAllConnections?.();
          server.close(() => resolve());
        });
      },
    };
    this.openHandles.add(handle);
    pageLog?.info("Local page listening on 127.0.0.1", { port: bound });
    return handle;
  }

  /**
   * @description Close every local page opened by this service
   * @return {Promise<void>} resolves when all listeners closed.
   * @method
   */
  async closeAll(): Promise<void> {
    for (const handle of [...this.openHandles]) {
      await handle.close();
    }
  }
}
