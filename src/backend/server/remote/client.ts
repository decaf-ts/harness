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

/**
 * @description The Content-Security-Policy an answer leaves with when no other
 * site may frame it
 * @summary Keeps every directive the answer already carries and replaces any
 * `frame-ancestors` with `frame-ancestors 'self'`, so own same-origin previews
 * stay allowed and a `sandbox` policy is untouched.
 * @param {unknown} value current `content-security-policy` header value.
 * @return {string} the policy with `frame-ancestors 'self'`.
 * @function frameAncestorsSelf
 * @category Server
 */
export function frameAncestorsSelf(value: unknown): string {
  const raw = (Array.isArray(value) ? value.join("; ") : String(value ?? "")).trim();
  const parts = raw
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/^frame-ancestors(\s|$)/i.test(part));
  parts.push("frame-ancestors 'self'");
  return parts.join("; ");
}

/**
 * @description Forbid another site from framing any answer of an entry
 * @summary The one owner of the anti-framing headers, called by the remote
 * entry and by the local page before any request is handled: every answer
 * leaves with `frame-ancestors 'self'` in its `Content-Security-Policy` and
 * `X-Frame-Options: SAMEORIGIN`. Other directives and headers stay untouched.
 * @param {ServerResponse} response the response to guard.
 * @return {void}
 * @function installFrameHeaders
 * @category Server
 */
export function installFrameHeaders(response: ServerResponse): void {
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
    set("content-security-policy", frameAncestorsSelf(current("content-security-policy")));
    set("x-frame-options", "SAMEORIGIN");
    if (headers && headersIndex >= 0) args[headersIndex] = headers;
    return (original as (...call: any[]) => any)(...args);
  }) as typeof response.writeHead;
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
