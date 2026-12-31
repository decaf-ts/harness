import "reflect-metadata";
import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { basename, extname, join, relative, resolve } from "node:path";
import { isPathInside } from "../../core/tools/FileSystemService";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { resolveHostConfig } from "./config";
import { HostError } from "./errors";

export const STATIC_SHELL_MIME: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".gz": "application/gzip",
};

export interface StaticShellRequest {
  readonly requestPath: string;
  readonly method?: string;
  readonly ifNoneMatch?: string;
}

export interface StaticShellOptions {
  readonly root: string;
  readonly indexFile?: string;
}

export interface StaticShellResponse {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly body?: Buffer;
}

function unauthorizedMethod(method: string | undefined): boolean {
  const normalized = (method ?? "GET").toUpperCase();
  return normalized !== "GET" && normalized !== "HEAD";
}

export function decodeStaticPath(requestPath: string): string {
  const withoutQuery = requestPath.split("?", 1)[0].split("#", 1)[0];
  let decoded: string;
  try {
    decoded = decodeURIComponent(withoutQuery || "/");
  } catch {
    throw new HostError("HOST_BAD_REQUEST", "Malformed static asset path");
  }
  if (decoded.includes("\0")) {
    throw new HostError("HOST_BAD_REQUEST", "Malformed static asset path");
  }
  return decoded.startsWith("/") ? decoded : `/${decoded}`;
}

export function resolveStaticTarget(root: string, requestPath: string): {
  target: string;
  root: string;
} {
  const canonicalRoot = resolve(root);
  const decoded = decodeStaticPath(requestPath);
  const target = resolve(canonicalRoot, `.${decoded}`);
  if (!isPathInside(canonicalRoot, target)) {
    throw new HostError(
      "HOST_FORBIDDEN",
      `Static path escapes the configured shell root: ${decoded}`
    );
  }
  return { target, root: canonicalRoot };
}

export function staticEtag(bytes: Buffer): string {
  return `W/"${createHash("sha1").update(bytes).digest("base64url")}"`;
}

/**
 * @description Cache-Control for one static file of the client shell
 * @summary The index file is never stored; a content-hashed bundle name
 * (`<name>-<8 chars A-Z0-9>.<ext>`) outside `assets/` and `desktop/` is
 * immutable; everything else is revalidated with `no-cache`.
 * @param {string} relativePath - the file path relative to the shell root.
 * @param {string} [indexFile="index.html"] - the name of the index file.
 * @return {string} the Cache-Control header value.
 * @function staticCacheControl
 * @category Server
 */
export function staticCacheControl(
  relativePath: string,
  indexFile = "index.html"
): string {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const index = indexFile.replace(/\\/g, "/").replace(/^\/+/, "");
  if (normalized === index) return "no-cache, no-store, must-revalidate";
  if (/^(assets|desktop)\//.test(normalized)) return "no-cache";
  const stem = basename(normalized, extname(normalized));
  if (/-[A-Z0-9]{8}$/.test(stem)) {
    return "public, max-age=31536000, immutable";
  }
  return "no-cache";
}

function response(
  status: number,
  headers: Record<string, string>,
  body?: Buffer
): StaticShellResponse {
  return body === undefined ? { status, headers } : { status, headers, body };
}

async function canonicalRoot(root: string): Promise<string> {
  try {
    return await realpath(resolve(root));
  } catch {
    return resolve(root);
  }
}

async function confineToRoot(
  realRoot: string,
  target: string,
  requestPath: string
): Promise<string | undefined> {
  let real: string;
  try {
    real = await realpath(target);
  } catch {
    return undefined;
  }
  if (!isPathInside(realRoot, real)) {
    throw new HostError(
      "HOST_FORBIDDEN",
      `Static path escapes the configured shell root: ${requestPath}`
    );
  }
  return real;
}

async function fileResponse(
  target: string,
  request: StaticShellRequest,
  realRoot: string,
  indexFile: string
): Promise<StaticShellResponse | undefined> {
  const real = await confineToRoot(realRoot, target, request.requestPath);
  if (real === undefined) return undefined;
  let info;
  try {
    info = await stat(real);
  } catch {
    return undefined;
  }
  if (!info.isFile()) return undefined;
  let body: Buffer;
  try {
    body = await readFile(real);
  } catch {
    return undefined;
  }
  const etag = staticEtag(body);
  const headers: Record<string, string> = {
    "content-type":
      STATIC_SHELL_MIME[extname(real).toLowerCase()] ??
      "application/octet-stream",
    "cache-control": staticCacheControl(relative(realRoot, real), indexFile),
    "x-content-type-options": "nosniff",
    etag,
    "content-length": String(body.byteLength),
  };
  if (request.ifNoneMatch !== undefined && request.ifNoneMatch === etag) {
    return response(304, headers);
  }
  if ((request.method ?? "GET").toUpperCase() === "HEAD") {
    return response(200, headers);
  }
  return response(200, headers, body);
}

function hasExtension(target: string): boolean {
  return extname(target).length > 0;
}

/**
 * @description Serve one file from the configured static shell root
 * @summary Resolves the request against the root, then re-checks the target
 * with `realpath` so symlinks and `..` segments cannot escape the shell root;
 * an escaping target is `HOST_FORBIDDEN`, and a missing target falls back to
 * `index.html` only for extensionless paths. Files are served with
 * `X-Content-Type-Options: nosniff`, the `Cache-Control` of
 * {@link staticCacheControl}, an ETag, and a length, and only `GET`/`HEAD` are
 * allowed.
 * @param {StaticShellRequest} request - the static request (path, method, if-none-match).
 * @param {StaticShellOptions} options - the shell root and optional index file.
 * @return {Promise<StaticShellResponse>} the status, headers, and optional body.
 * @function serveStaticShell
 * @category Server
 */
export async function serveStaticShell(
  request: StaticShellRequest,
  options: StaticShellOptions
): Promise<StaticShellResponse> {
  if (unauthorizedMethod(request.method)) {
    throw new HostError(
      "HOST_METHOD_NOT_ALLOWED",
      "The static shell only serves GET and HEAD"
    );
  }
  const { target } = resolveStaticTarget(options.root, request.requestPath);
  const realRoot = await canonicalRoot(options.root);
  const indexFile = options.indexFile ?? "index.html";
  const resolvedTarget = await confineToRoot(
    realRoot,
    target,
    request.requestPath
  );
  let info;
  if (resolvedTarget !== undefined) {
    try {
      info = await stat(resolvedTarget);
    } catch {
      info = undefined;
    }
  }
  if (resolvedTarget !== undefined && info?.isDirectory()) {
    const served = await fileResponse(
      join(resolvedTarget, indexFile),
      request,
      realRoot,
      indexFile
    );
    if (served) return served;
    return response(404, { "cache-control": "no-store" });
  }
  if (resolvedTarget !== undefined && info?.isFile()) {
    const served = await fileResponse(resolvedTarget, request, realRoot, indexFile);
    if (served) return served;
    return response(404, { "cache-control": "no-store" });
  }
  if (!hasExtension(target)) {
    const fallback = await fileResponse(
      join(realRoot, indexFile),
      request,
      realRoot,
      indexFile
    );
    if (fallback) return fallback;
  }
  return response(404, { "cache-control": "no-store" });
}

/**
 * @description Decaf service that serves the built harness web shell
 * @summary Reads the static root and index from the host config
 * (`HARNESS__HOST__STATIC_ROOT` / `HARNESS__HOST__STATIC_INDEX`) and delegates
 * to {@link serveStaticShell}, which confines every target to the real static
 * root and emits `X-Content-Type-Options: nosniff`.
 * @class StaticShellService
 * @category Server
 */
@service("harness-host-static-shell")
export class StaticShellService extends Service {
  constructor() {
    super();
  }

  /**
   * @description Serve a static shell request from the configured root
   * @param {StaticShellRequest} request - the static request to serve.
   * @param {...MaybeContextualArg} args - contextual arguments for logging.
   * @return {Promise<StaticShellResponse>} the served response.
   * @method serve
   * @category Server
   */
  async serve(
    request: StaticShellRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<StaticShellResponse> {
    const { log } = this.logCtx(args, this.serve);
    const config = resolveHostConfig();
    const root =
      typeof config.staticRoot === "string" && config.staticRoot.length > 0
        ? config.staticRoot
        : undefined;
    if (root === undefined) {
      throw new HostError(
        "HOST_UNAVAILABLE",
        "No static shell root is configured; set HARNESS__HOST__STATIC_ROOT"
      );
    }
    const served = await serveStaticShell(request, {
      root,
      indexFile: config.staticIndex,
    });
    log.debug("Served harness static shell request", {
      path: request.requestPath,
      status: served.status,
    });
    return served;
  }
}
