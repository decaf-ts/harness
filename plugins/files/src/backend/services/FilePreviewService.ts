import "reflect-metadata";
import { randomBytes } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { FilesNotFoundError, FilesValidationError } from "../../shared/errors";
import type { WorkspaceFilesPreview } from "../../shared/workspace-files";
import { relativeSegments } from "../confined-files";
import type { FileDownload, FileOpenService } from "./FileOpenService";

/** How long a ticket opens files. */
export const FILES_PREVIEW_TICKET_MS = 15 * 60_000;
/** Most tickets alive at once; the oldest goes first. */
const MAX_TICKETS = 64;

interface Ticket {
  readonly workspaceId: string;
  readonly expiresAt: number;
}

/**
 * @description Tickets of the HTML preview
 * @summary A sandboxed frame sends no bearer token, so the address of a preview
 * carries a random, short-lived ticket bound to one workspace; the path after it
 * is workspace-relative, so relative addresses of the page resolve. Tickets live in memory only: they are gone when the server stops.
 * @class FilePreviewService
 */
@service("harness-files-preview")
export class FilePreviewService extends Service {
  private readonly tickets = new Map<string, Ticket>();

  constructor() {
    super();
  }

  /**
   * @description Issue the preview address of one workspace file
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} body - `{ path }`.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceFilesPreview>} address relative to the server.
   * @throws {FilesValidationError} (400) bad body or path.
   */
  async issue(
    workspaceId: string,
    body: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesPreview> {
    const { ctxArgs } = await this.logCtx(args, "issue", true);
    const { path } = (body ?? {}) as { path?: unknown };
    const segments = relativeSegments(path);
    if (!segments.length) throw new FilesValidationError("The path must name a file");
    // Proves the file is in the workspace before an address exists for it.
    const file = await this.opener().download(workspaceId, segments.join("/"), ...ctxArgs);
    file.stream.destroy();
    const now = Date.now();
    for (const [key, ticket] of this.tickets) {
      if (ticket.expiresAt <= now) this.tickets.delete(key);
    }
    while (this.tickets.size >= MAX_TICKETS) {
      this.tickets.delete(this.tickets.keys().next().value as string);
    }
    const key = randomBytes(32).toString("base64url");
    this.tickets.set(key, {
      workspaceId,
      expiresAt: now + FILES_PREVIEW_TICKET_MS,
    });
    return { url: `/files-preview/${key}/${segments.map(encodeURIComponent).join("/")}` };
  }

  /**
   * @description Open one file of a ticket's workspace
   * @param {string} ticket - the ticket of the address.
   * @param {string} rest - percent-encoded workspace-relative path, without query.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<FileDownload>} the confined file.
   * @throws {FilesNotFoundError} (404) unknown or expired ticket, missing file.
   * @throws {FilesValidationError} (400) a segment that leaves the workspace.
   */
  async open(
    ticket: string,
    rest: string,
    ...args: MaybeContextualArg<any>
  ): Promise<FileDownload> {
    const { ctxArgs } = await this.logCtx(args, "open", true);
    const found = this.tickets.get(ticket);
    if (!found || found.expiresAt <= Date.now()) {
      throw new FilesNotFoundError("Unknown preview");
    }
    let below: string[];
    try {
      below = rest.split("/").map(decodeURIComponent);
    } catch {
      throw new FilesValidationError("Malformed path");
    }
    if (below.some((part) => !part || part === "." || part === ".." || /[/\\\0]/.test(part))) {
      throw new FilesValidationError("The path leaves the workspace");
    }
    return this.opener().download(found.workspaceId, below.join("/"), ...ctxArgs);
  }

  private opener(): FileOpenService {
    return Service.get<FileOpenService>("harness-files-open");
  }
}
