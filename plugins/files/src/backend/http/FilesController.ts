import "reflect-metadata";
import { Body, Controller, Get, Post, Query, Req } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type {
  FileOpenRequest,
  FileOpenResult,
  WorkspaceFileOpenRequest,
  WorkspaceIndex,
} from "../../shared/contracts";
import { FileOpenService } from "../services/FileOpenService";
import { FileSearchService } from "../services/FileSearchService";

/** Minimal peer request surface read by the open route. */
interface FilesHttpRequest {
  readonly socket?: { readonly remoteAddress?: string };
}

function searchService(): FileSearchService {
  return Service.get<FileSearchService>("harness-files-search");
}

function openService(): FileOpenService {
  return Service.get<FileOpenService>("harness-files-open");
}

/**
 * @description REST surface for the files plugin
 * @summary Mounted at `/files` when `files.surface.enabled` is true. The routes
 * let the Angular picker index the server-configured workspace and open a path;
 * the always-available settings routes live in {@link FilesSettingsController}.
 * Every handler delegates to a decaf service with the injected request context,
 * so authorization and logging use the same path as the rest of the harness.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class FilesController
 * @category Plugins
 * @example
 * ```typescript
 * const index = await fetch("http://127.0.0.1:3080/files/search").then((r) =>
 *   r.json(),
 * );
 * console.log(index.files.length, index.truncated);
 * ```
 */
@Controller("files")
export class FilesController {
  static readonly description =
    "Serves the files REST API for workspace search and file opening.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Index the configured workspace
   * @summary `sessionId` is optional; when present it must reference an
   * existing durable session. The index is always built from the
   * server-configured workspace root.
   * @param {string} [sessionId] - optional durable session id.
   * @returns {Promise<WorkspaceIndex>} the path index and truncation flag.
   * @throws {FilesDisabledError} when search is disabled.
   * @throws {FilesNotFoundError} when `sessionId` is unknown.
   * @throws {FilesSearchError} when no workspace root is configured.
   */
  @Get("search")
  search(
    @Query("sessionId") sessionId?: string
  ): Promise<WorkspaceIndex> {
    const id =
      typeof sessionId === "string" && sessionId.length > 0
        ? sessionId
        : undefined;
    return searchService().search({ sessionId: id }, this.context);
  }

  /**
   * @description Open or reveal a workspace path
   * @summary A body without `workspaceId` keeps the original contract: the
   * path is resolved under the configured workspace root and the reply carries
   * the canonical path. With `workspaceId` the body is exactly
   * `{ workspaceId, path, action? }`, the peer must be loopback and the reply
   * path is workspace-relative.
   * @param {FileOpenRequest | WorkspaceFileOpenRequest} body - the open request.
   * @param {FilesHttpRequest} request - request carrying the peer socket address.
   * @returns {Promise<FileOpenResult>} the open receipt.
   */
  @Post("open")
  open(
    @Body() body: FileOpenRequest | WorkspaceFileOpenRequest,
    @Req() request: FilesHttpRequest
  ): Promise<FileOpenResult> {
    return openService().open(
      body,
      request?.socket?.remoteAddress,
      this.context
    );
  }
}
