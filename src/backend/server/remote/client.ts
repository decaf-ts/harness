import { existsSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { CONNECTION_TYPES, HARNESS_CONNECTION_TYPE, type ConnectionType } from "../../../shared/updates";
import { serveStaticShell } from "../host/StaticShellService";
import { compressResponse } from "./compression";

/**
 * @description Command the owner runs to build the client page remote control serves
 * @type {string}
 * @const REMOTE_CLIENT_COMMAND
 * @category Server
 */
export const REMOTE_CLIENT_COMMAND = "npm run build:client";

/**
 * @description Environment variable that overrides the built client page folder
 * @summary Used by tests and deployments that keep the built page outside the
 * checkout; absent, the page is read from `build/client/browser`.
 * @type {string}
 * @const REMOTE_CLIENT_ROOT_ENV
 * @category Server
 */
export const REMOTE_CLIENT_ROOT_ENV = "HARNESS__REMOTE__CLIENT_ROOT";

/**
 * @description Folder holding the built client page (`index.html` and its assets)
 * @param {Record<string, string | undefined>} [source] environment source.
 * @param {string} [cwd] base folder of the checkout.
 * @return {string} the absolute or cwd-relative folder.
 * @function resolveRemoteClientRoot
 * @category Server
 */
export function resolveRemoteClientRoot(
  source: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd()
): string {
  const configured = (source[REMOTE_CLIENT_ROOT_ENV] ?? "").trim();
  return configured.length > 0 ? configured : join(cwd, "build", "client", "browser");
}

/**
 * @description Whether the built client page is present
 * @param {string} root the built client root.
 * @return {boolean} true when `index.html` exists in it.
 * @function remoteClientAvailable
 * @category Server
 */
export function remoteClientAvailable(root: string): boolean {
  return existsSync(join(root, "index.html"));
}

/**
 * @description Whether a request path addresses the application under `/api`
 * @param {string} path the URL path, without query.
 * @return {boolean} true for `/api` and `/api/...`.
 * @function isApiPath
 * @category Server
 */
export function isApiPath(path: string): boolean {
  return path === "/api" || path.startsWith("/api/");
}

/**
 * @description Remove the `/api` prefix from a raw request URL
 * @summary The page reaches the application at `<origin>/api`; the entry and
 * the local page hand the request to the application of the same process with
 * the prefix taken out. `/api` alone becomes `/`, `/api?x` becomes `/?x`.
 * @param {string} rawUrl the raw request URL, path plus optional query.
 * @return {string} the URL without the `/api` prefix.
 * @function stripApiPrefix
 * @category Server
 */
export function stripApiPrefix(rawUrl: string): string {
  const match = /^\/api(?=\/|\?|$)/.exec(rawUrl);
  if (!match) return rawUrl;
  const rest = rawUrl.slice(match[0].length);
  return rest.length === 0 ? "/" : rest.startsWith("?") ? `/${rest}` : rest;
}

/**
 * @description Write the API address and an empty token into the built page
 * @summary The page served by the entry or the local page reaches the API under
 * the same origin at `/api`, so the API base is `/<origin>/api` and no bearer
 * token is sent: the entry admitted the device by its cookie, and the local
 * page is served to this computer only. This function is the one writer of the
 * page globals.
 * @param {string} html the built `index.html` text.
 * @param {{ connection?: ConnectionType, desktop?: boolean }} [options] connection
 * type forced for this page, and whether the page is the desktop application
 * (`HARNESS_DESKTOP` true).
 * @return {string} the page with the globals written before the first script.
 * @function injectRemoteApi
 * @category Server
 */
export function injectRemoteApi(
  html: string,
  options: { connection?: ConnectionType; desktop?: boolean } = {}
): string {
  const desktop = options.desktop === true ? " globalThis.HARNESS_DESKTOP = true;" : "";
  const forced =
    options.connection && CONNECTION_TYPES.includes(options.connection)
      ? ` globalThis.${HARNESS_CONNECTION_TYPE} = ${JSON.stringify(options.connection)};`
      : "";
  const script = `<script>globalThis.HARNESS_API_BASE_URL = location.origin + "/api"; globalThis.HARNESS_API_TOKEN = "";${desktop}${forced}</script>`;
  const head = /<head[^>]*>/i.exec(html);
  if (head) {
    const at = head.index + head[0].length;
    return `${html.slice(0, at)}${script}${html.slice(at)}`;
  }
  return `${script}${html}`;
}

/**
 * @description What one page answer needs
 * @interface ClientPageOptions
 * @category Server
 */
export interface ClientPageOptions {
  /** The request whose `if-none-match` and `accept-encoding` are read. */
  readonly request: IncomingMessage;
  /** The response to write the page or its file into. */
  readonly response: ServerResponse;
  /** Folder of the built page (`index.html` and its assets). */
  readonly clientRoot: string;
  /** The raw request path, query included. */
  readonly requestPath: string;
  /** Connection type forced in the page. */
  readonly connection?: ConnectionType;
  /** Whether the page is the desktop application's local page. */
  readonly desktop?: boolean;
  /** Compressed files of the page by ETag, shared by every answer. */
  readonly compressedPage?: Map<string, Buffer>;
}

function sendClientError(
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

/**
 * @description Answer one request with the built page or one of its files
 * @summary The one place that serves the built client page, for the remote
 * entry and for the local page of the desktop app. A missing page is `503`;
 * `serveStaticShell` resolves the path inside the folder and returns the file
 * with its ETag; an HTML answer gets the page globals written by
 * {@link injectRemoteApi}; the other files may travel compressed when the
 * request accepts gzip. A path that leaves the folder is `403`, any other
 * static error `400`.
 * @param {ClientPageOptions} options the request, response and page options.
 * @return {Promise<void>} resolves when the answer was written.
 * @function serveClientPage
 * @category Server
 */
export async function serveClientPage(options: ClientPageOptions): Promise<void> {
  const { request, response, clientRoot, requestPath } = options;
  if (!remoteClientAvailable(clientRoot)) {
    sendClientError(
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
    compressResponse(request, response, isHtml ? undefined : options.compressedPage);
    if (served.body !== undefined && isHtml) {
      const body = Buffer.from(
        injectRemoteApi(served.body.toString("utf8"), {
          ...(options.connection ? { connection: options.connection } : {}),
          ...(options.desktop === true ? { desktop: true } : {}),
        }),
        "utf8"
      );
      response.setHeader("content-length", String(body.byteLength));
      response.end(body);
      return;
    }
    response.end(served.body);
  } catch (error) {
    const status =
      (error as { status?: number })?.status ?? (error as { code?: number })?.code;
    sendClientError(
      response,
      status === 403 ? 403 : 400,
      (error as Error)?.message ?? "The page could not be served",
      status === 403 ? "Forbidden" : "Bad Request"
    );
  }
}
