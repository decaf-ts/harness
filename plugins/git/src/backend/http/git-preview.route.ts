import "reflect-metadata";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { open, readlink, realpath, stat } from "node:fs/promises";
import { extname, relative } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  GIT_MAX_PREVIEW_TICKETS,
  GIT_PREVIEW_MAX_BYTES,
  relativePathProblem,
  type GitPreviewAddress,
} from "../../shared/contracts.js";
import {
  GitForbiddenError,
  GitNotFoundError,
  GitTooLargeError,
  GitValidationError,
} from "../../shared/errors.js";
import {
  confinePath,
  insideRoot,
  refuseGitDirectory,
  resolveWorkspaceRoot,
} from "../workspace-gate.js";

/** Content security policy of every preview answer. */
export const GIT_PREVIEW_CSP =
  "sandbox allow-scripts allow-popups allow-downloads allow-modals; object-src 'none'";

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  ico: "image/x-icon",
  avif: "image/avif",
  woff: "font/woff",
  woff2: "font/woff2",
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  mp4: "video/mp4",
  webm: "video/webm",
};

/**
 * @description Content type of one preview path by extension
 * @param {string} path - file path or name.
 * @return {string} the media type, `application/octet-stream` when unknown.
 * @function previewContentType
 */
export function previewContentType(path: string): string {
  const extension = extname(path).replace(/^\./, "").toLowerCase();
  return CONTENT_TYPES[extension] ?? "application/octet-stream";
}

interface Ticket {
  readonly workspaceId: string;
}

/** One opened preview file. */
export interface GitPreviewFile {
  contentType: string;
  bytes: Buffer;
}

/**
 * @description Short-lived preview tickets of the git screen
 * @summary Registered as `harness-git-preview`. A sandboxed frame cannot send
 * the bearer token, so the preview address carries a random ticket (32 bytes,
 * base64url) bound to one workspace. At most 64 tickets are alive at once; the
 * oldest goes first. Tickets are memory only and disappear when the plugin
 * stops. A path with a `.git` segment, in any case, is refused (403), links
 * into one included.
 * @class GitPreviewService
 * @extends Service
 */
@service("harness-git-preview")
export class GitPreviewService extends Service {
  private readonly tickets = new Map<string, Ticket>();

  constructor() {
    super();
  }

  /**
   * @description Issue the preview address of one workspace file
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative file path.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitPreviewAddress>} the address relative to the server.
   * @method
   */
  async issue(
    workspaceId: string,
    path: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<GitPreviewAddress> {
    const { log } = (await this.logCtx(args, "issue", true)).for(this.issue);
    const problem = relativePathProblem(path);
    if (problem !== null) throw new GitValidationError(problem);
    refuseGitDirectory(path as string);
    const root = await resolveWorkspaceRoot(workspaceId);
    const canonical = await confinePath(root, path, { mustExist: true });
    // a link may lead into one under another name
    refuseGitDirectory(relative(await realpath(root), canonical));
    const info = await stat(canonical);
    if (!info.isFile()) {
      throw new GitValidationError("The preview path must name a file");
    }
    while (this.tickets.size >= GIT_MAX_PREVIEW_TICKETS) {
      this.tickets.delete(this.tickets.keys().next().value as string);
    }
    const ticket = randomBytes(32).toString("base64url");
    this.tickets.set(ticket, { workspaceId });
    const segments = (path as string)
      .split(/[\\/]+/)
      .filter((segment) => segment !== "")
      .map(encodeURIComponent);
    log.debug("Issued git preview");
    return { url: `/git-preview/${ticket}/${segments.join("/")}` };
  }

  /**
   * @description Open one file of a ticket's workspace
   * @summary The ticket is compared in constant time, the path is confined by
   * real path and the opened file is proved to sit inside the workspace and to
   * be the same file the path names.
   * @param {string} ticket - the ticket of the address.
   * @param {string} restRaw - percent-encoded path below the ticket.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitPreviewFile>} file bytes and content type.
   * @method
   */
  async open(
    ticket: string,
    restRaw: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GitPreviewFile> {
    const { log } = (await this.logCtx(args, "open", true)).for(this.open);
    const found = this.findTicket(ticket);
    if (found === undefined) {
      throw new GitNotFoundError("Unknown preview");
    }
    let segments: string[];
    try {
      segments = restRaw.split("/").map((segment) => decodeURIComponent(segment));
    } catch {
      throw new GitValidationError("Malformed preview path");
    }
    if (
      segments.some(
        (segment) =>
          segment === "" ||
          segment === "." ||
          segment === ".." ||
          /[/\\\0]/.test(segment)
      )
    ) {
      throw new GitValidationError("The preview path leaves the workspace");
    }
    const root = await resolveWorkspaceRoot(found.workspaceId);
    refuseGitDirectory(segments.join("/"));
    const canonical = await confinePath(root, segments.join("/"), {
      mustExist: true,
    });
    refuseGitDirectory(relative(await realpath(root), canonical));
    let handle;
    try {
      handle = await open(
        canonical,
        fsConstants.O_RDONLY |
          (fsConstants.O_NOFOLLOW ?? 0) |
          (fsConstants.O_NONBLOCK ?? 0)
      );
    } catch {
      throw new GitNotFoundError("The preview file cannot be opened");
    }
    try {
      const info = await handle.stat();
      if (!info.isFile()) {
        throw new GitValidationError("The preview path must name a file");
      }
      if (info.size > GIT_PREVIEW_MAX_BYTES) {
        throw new GitTooLargeError("The preview file exceeds the size limit");
      }
      let canonicalRoot: string;
      try {
        canonicalRoot = await stat(root).then(() => root);
      } catch {
        throw new GitNotFoundError("The workspace root cannot be resolved");
      }
      if (process.platform === "linux") {
        try {
          const opened = await readlink(`/proc/self/fd/${handle.fd}`);
          const target = opened.replace(/ \(deleted\)$/, "");
          if (!insideRoot(canonicalRoot, target)) {
            throw new GitForbiddenError(
              "The opened file is outside the workspace"
            );
          }
        } catch (error: unknown) {
          if (error instanceof GitForbiddenError) throw error;
          const code = (error as NodeJS.ErrnoException)?.code;
          if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
        }
      }
      const current = await stat(canonical);
      if (current.dev !== info.dev || current.ino !== info.ino) {
        throw new GitForbiddenError("The preview file changed while opening");
      }
      const bytes = await handle.readFile();
      log.debug("Served git preview", { bytes: bytes.length });
      return { contentType: previewContentType(canonical), bytes };
    } finally {
      await handle.close();
    }
  }

  /**
   * @description Drop every ticket (plugin stop)
   * @return {void}
   * @method
   */
  clear(): void {
    this.tickets.clear();
  }

  private findTicket(ticket: string): Ticket | undefined {
    const presented = Buffer.from(ticket, "utf8");
    for (const [key, value] of this.tickets) {
      const candidate = Buffer.from(key, "utf8");
      if (
        candidate.length === presented.length &&
        timingSafeEqual(candidate, presented)
      ) {
        return value;
      }
    }
    return undefined;
  }
}

function writePreviewError(
  response: any,
  status: number,
  message: string
): void {
  const body = JSON.stringify({ statusCode: status, message });
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": String(Buffer.byteLength(body, "utf8")),
    "cache-control": "no-store",
  });
  response.end(body);
}

/**
 * @description Raw HTTP handler of the preview address
 * @summary Registered on `/git-preview/*`. It never logs the address.
 * @return {function} the request handler.
 * @function createGitPreviewHandler
 */
export function createGitPreviewHandler(): (
  request: any,
  response: any
) => Promise<void> {
  return async (request: any, response: any): Promise<void> => {
    try {
      const rawUrl = String(request?.url ?? "/");
      const pathname = rawUrl.split("?")[0];
      if (!pathname.startsWith("/git-preview/")) {
        writePreviewError(response, 404, "Not found");
        return;
      }
      const rest = pathname.slice("/git-preview/".length);
      const slash = rest.indexOf("/");
      if (slash <= 0) {
        writePreviewError(response, 400, "A ticket and path are required");
        return;
      }
      const ticket = rest.slice(0, slash);
      if (!/^[A-Za-z0-9_-]{43}$/.test(ticket)) {
        writePreviewError(response, 404, "Unknown preview");
        return;
      }
      const restRaw = rest.slice(slash + 1);
      if (restRaw === "") {
        writePreviewError(response, 400, "A file path is required");
        return;
      }
      const file = await Service.get<GitPreviewService>(
        "harness-git-preview"
      ).open(ticket, restRaw);
      response.writeHead(200, {
        "content-type": file.contentType,
        "content-length": String(file.bytes.length),
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
        "content-security-policy": GIT_PREVIEW_CSP,
      });
      response.end(file.bytes);
    } catch (error: unknown) {
      const status =
        typeof (error as { code?: unknown })?.code === "number"
          ? ((error as { code: number }).code)
          : 500;
      writePreviewError(
        response,
        status,
        error instanceof Error ? error.message : "preview failed"
      );
    }
  };
}
