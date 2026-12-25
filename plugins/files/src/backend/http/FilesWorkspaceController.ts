import "reflect-metadata";
import { pipeline } from "node:stream/promises";
import type { IncomingMessage } from "node:http";
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  Sse,
} from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { Observable } from "rxjs";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { FilesTooLargeError, FilesValidationError } from "../../shared/errors";
import {
  WORKSPACE_FILES_SAVE_MAX_BYTES,
  WORKSPACE_FILES_UPLOAD_MAX_BYTES,
  type WorkspaceFilesContent,
  type WorkspaceFilesCreated,
  type WorkspaceFilesPathResult,
  type WorkspaceFilesPage,
  type WorkspaceFilesPreview,
  type WorkspaceFilesSaveResult,
  type WorkspaceFilesSearchResult,
  type WorkspaceFilesTreeResult,
  type WorkspaceFilesUploadResult,
} from "../../shared/workspace-files";
import type { FilePreviewService } from "../services/FilePreviewService";
import { FileContentService } from "../services/FileContentService";
import { FileUploadService } from "../services/FileUploadService";
import { FileMutationService } from "../services/FileMutationService";
import { FileOpenService } from "../services/FileOpenService";
import { FileSearchService } from "../services/FileSearchService";
import { FileTreeService } from "../services/FileTreeService";
import { FileWatchService } from "../services/FileWatchService";

function searchService(): FileSearchService {
  return Service.get<FileSearchService>("harness-files-search");
}

function treeService(): FileTreeService {
  return Service.get<FileTreeService>("harness-files-tree");
}

function contentService(): FileContentService {
  return Service.get<FileContentService>("harness-files-content");
}

/**
 * The bytes of a raw request body, refused from the headers before anything is
 * read or written, then counted while reading. A body parser would have consumed
 * any other content type, so it is refused rather than read as empty.
 */
function rawBody(request: IncomingMessage, limit: number): AsyncGenerator<Buffer> {
  const type = String(request.headers["content-type"] ?? "").split(";", 1)[0].trim();
  if (type.toLowerCase() !== "application/octet-stream") {
    throw new FilesValidationError("The body must be application/octet-stream");
  }
  const tooLarge = () => new FilesTooLargeError(`The body exceeds ${limit} bytes`);
  if (Number(request.headers["content-length"] ?? 0) > limit) throw tooLarge();
  return (async function* () {
    let size = 0;
    // Leaving the loop must not destroy the socket, or the 413 is never delivered.
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += (chunk as Buffer).length;
      if (size > limit) throw tooLarge();
      yield chunk as Buffer;
    }
    if (!request.complete) throw new FilesValidationError("The body was cut short");
  })();
}

function uploadService(): FileUploadService {
  return Service.get<FileUploadService>("harness-files-upload");
}

function mutationService(): FileMutationService {
  return Service.get<FileMutationService>("harness-files-mutations");
}

function watchService(): FileWatchService {
  return Service.get<FileWatchService>("harness-files-watch");
}

function openService(): FileOpenService {
  return Service.get<FileOpenService>("harness-files-open");
}

/** Minimal response surface used to stream a download attachment. */
interface FilesHttpResponse {
  writeHead(status: number, headers: Record<string, string>): unknown;
}

function sanitizeFilename(path: string): string {
  const base = path.split("/").pop() ?? "file";
  const sanitized = base.replace(/[^A-Za-z0-9._-]/g, "_");
  return sanitized.length > 0 ? sanitized : "file";
}

function attachmentDisposition(filename: string): string {
  const sanitized = sanitizeFilename(filename);
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${sanitized}"; filename*=UTF-8''${encoded}`;
}

/**
 * @description REST surface of the files plugin for workspace-scoped routes
 * @summary Mounted at `/workspaces` when the files plugin is enabled, and
 * unmounted (`404`) while it is disabled. It serves the workspace files tab:
 * `GET /workspaces/:workspaceId/files/tree`, `GET
 * /workspaces/:workspaceId/files/search`, `GET
 * /workspaces/:workspaceId/files/changes` (SSE) and `GET
 * /workspaces/:workspaceId/files/download`. The core `files/list`, `files/read`, `files/raw` and
 * `files/meta` routes live in `src/backend/server` and are not touched here. Every
 * handler delegates to a decaf service with the injected request context.
 * @class FilesWorkspaceController
 * @category Plugins
 * @example
 * ```typescript
 * const result = await fetch(
 *   "http://127.0.0.1:3080/workspaces/w1/files/search?q=app",
 * ).then((response) => response.json());
 * console.log(result.count, result.matches);
 * ```
 */
@Controller("workspaces")
export class FilesWorkspaceController {
  static readonly description =
    "Serves the workspace files tab routes: workspace search, the change stream and downloads.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Search files and folders across one workspace
   * @summary `q` is required; `exclude` is repeatable; `hidden` and
   * `gitignore` default to `false` and `true`. Validation, workspace lookup and
   * budgets run in {@link FileSearchService.workspaceSearch}.
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} q - query text (1-256 chars).
   * @param {unknown} exclude - repeatable normalized exclusion rules.
   * @param {unknown} hidden - `true` to include hidden entries.
   * @param {unknown} gitignore - `false` to ignore `.gitignore` rules.
   * @returns {Promise<WorkspaceFilesSearchResult>} matches and truncation/incompleteness flags.
   * @throws {FilesValidationError} (400) for invalid parameters.
   * @throws {WorkspaceError} (404) for an unknown workspace.
   * @throws {WorkspaceSearchTimeoutError} (503) when the walk passes its deadline.
   */
  @Get(":workspaceId/files/search")
  search(
    @Param("workspaceId") workspaceId: string,
    @Query("q") q: unknown,
    @Query("exclude") exclude: unknown,
    @Query("hidden") hidden: unknown,
    @Query("gitignore") gitignore: unknown
  ): Promise<WorkspaceFilesSearchResult> {
    return searchService().workspaceSearch(
      workspaceId,
      { q, exclude, hidden, gitignore },
      this.context
    );
  }

  /**
   * @description List one folder of a workspace
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative folder (`.` when absent).
   * @returns {Promise<WorkspaceFilesTreeResult>} entries and truncation flag.
   * @throws {FilesValidationError} (400), {FilesForbiddenError} (403), {FilesNotFoundError} (404).
   */
  @Get(":workspaceId/files/tree")
  tree(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: unknown
  ): Promise<WorkspaceFilesTreeResult> {
    return treeService().list(workspaceId, path, this.context);
  }

  /**
   * @description Read one workspace file with its version
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative file.
   * @returns {Promise<WorkspaceFilesContent>} text, binary or too-large.
   */
  @Get(":workspaceId/files/content")
  content(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: unknown
  ): Promise<WorkspaceFilesContent> {
    return contentService().content(workspaceId, path, this.context);
  }

  /**
   * @description Issue the address of the sandboxed preview of one file
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} body - `{ path }`.
   * @returns {Promise<WorkspaceFilesPreview>} address relative to the server.
   */
  @Post(":workspaceId/files/preview")
  preview(
    @Param("workspaceId") workspaceId: string,
    @Body() body: unknown
  ): Promise<WorkspaceFilesPreview> {
    return Service.get<FilePreviewService>("harness-files-preview").issue(
      workspaceId,
      body,
      this.context
    );
  }

  /**
   * @description Read one page of a large text file
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative file.
   * @param {unknown} offset - byte offset.
   * @returns {Promise<WorkspaceFilesPage>} the page.
   */
  @Get(":workspaceId/files/content/page")
  page(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: unknown,
    @Query("offset") offset: unknown
  ): Promise<WorkspaceFilesPage> {
    return contentService().page(workspaceId, path, offset, this.context);
  }

  /**
   * @description Save a workspace text file
   * @summary The body is raw (`application/octet-stream`), the text in UTF-8, at
   * most 8388608 bytes.
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative file.
   * @param {unknown} version - version returned by the read.
   * @param {IncomingMessage} request - raw request.
   * @returns {Promise<WorkspaceFilesSaveResult>} the new version.
   * @throws {FilesTooLargeError} (413) for a larger body.
   */
  @Put(":workspaceId/files/content")
  async save(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: unknown,
    @Query("version") version: unknown,
    @Req() request: IncomingMessage
  ): Promise<WorkspaceFilesSaveResult> {
    const chunks: Buffer[] = [];
    for await (const chunk of rawBody(request, WORKSPACE_FILES_SAVE_MAX_BYTES)) {
      chunks.push(chunk);
    }
    return contentService().save(workspaceId, path, version, Buffer.concat(chunks), this.context);
  }

  /**
   * @description Create an empty file or a folder
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} body - exact body of the route.
   * @returns {Promise<WorkspaceFilesCreated>} see `FileMutationService.create`.
   */
  @Post(":workspaceId/files/create")
  create(
    @Param("workspaceId") workspaceId: string,
    @Body() body: unknown
  ): Promise<WorkspaceFilesCreated> {
    return mutationService().create(workspaceId, body, this.context);
  }

  /**
   * @description Rename an entry inside its folder
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} body - exact body of the route.
   * @returns {Promise<WorkspaceFilesPathResult>} see `FileMutationService.rename`.
   */
  @Post(":workspaceId/files/rename")
  rename(
    @Param("workspaceId") workspaceId: string,
    @Body() body: unknown
  ): Promise<WorkspaceFilesPathResult> {
    return mutationService().rename(workspaceId, body, this.context);
  }

  /**
   * @description Delete an entry permanently
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} body - exact body of the route.
   * @returns {Promise<WorkspaceFilesPathResult>} see `FileMutationService.remove`.
   */
  @Post(":workspaceId/files/delete")
  remove(
    @Param("workspaceId") workspaceId: string,
    @Body() body: unknown
  ): Promise<WorkspaceFilesPathResult> {
    return mutationService().remove(workspaceId, body, this.context);
  }

  /**
   * @description Upload one file into a workspace
   * @summary The body is raw (`application/octet-stream`), at most 134217728 bytes.
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative target.
   * @param {unknown} replace - `false` refuses an existing name (409); otherwise replaced.
   * @param {IncomingMessage} request - raw request.
   * @returns {Promise<WorkspaceFilesUploadResult>} path and size.
   */
  @Post(":workspaceId/files/upload")
  async upload(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: unknown,
    @Query("replace") replace: unknown,
    @Req() request: IncomingMessage
  ): Promise<WorkspaceFilesUploadResult> {
    return uploadService().upload(
      workspaceId,
      path,
      replace,
      rawBody(request, WORKSPACE_FILES_UPLOAD_MAX_BYTES),
      this.context
    );
  }

  /**
   * @description Download one workspace file as an attachment
   * @summary Confines the path with {@link FileOpenService.download} before
   * any byte is written, so refusals keep their status codes (`400`, `403`,
   * `404`, `413`). A served file carries `Content-Type`,
   * `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`,
   * `Content-Security-Policy: default-src 'none'; sandbox` and
   * `Cache-Control: no-store`, and its bytes are streamed from the opened
   * file handle.
   * @param {string} workspaceId - registered workspace id.
   * @param {string | undefined} path - workspace-relative file path.
   * @param {FilesHttpResponse} response - response receiving the streamed bytes.
   * @returns {Promise<void>} resolves once the stream ends.
   * @throws {FilesOpenError} (403) escape or (404) missing file.
   * @throws {FilesValidationError} (400) directory or invalid path.
   * @throws {FilesTooLargeError} (413) file above `files.download.maxBytes`.
   */
  @Get(":workspaceId/files/download")
  async download(
    @Param("workspaceId") workspaceId: string,
    @Query("path") path: string | undefined,
    @Res() response: FilesHttpResponse
  ): Promise<void> {
    const file = await openService().download(
      workspaceId,
      path as string,
      this.context
    );
    response.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(file.size),
      "Content-Disposition": attachmentDisposition(file.relative),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "no-store",
    });
    try {
      await pipeline(
        file.stream,
        response as unknown as NodeJS.WritableStream
      );
    } catch {
      // The client disconnected or the read failed after the headers were sent.
    }
  }

  /**
   * @description Stream change frames for the named workspace directories
   * @summary Validates the `dir` values, resolves the workspace and checks
   * every directory's confinement before the stream starts, so refusals keep
   * their status codes (`400`, `403`, `404`, `429`). The stream sends `ready`
   * once, then coalesced `change` frames `{ dirs }`. Closing the HTTP response
   * unsubscribes every directory and closes the `fs.watch` handles whose last
   * subscriber left.
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} dir - repeatable workspace-relative directories (`.` is the root).
   * @returns {Promise<Observable<MessageEvent>>} the SSE frame stream.
   * @throws {FilesValidationError} (400) for missing or invalid `dir` values.
   * @throws {WorkspaceError} (404) for an unknown workspace.
   * @throws {FilesForbiddenError} (403) when a directory escapes the workspace.
   * @throws {FilesStreamLimitError} (429) when the workspace holds 64 streams.
   */
  @Sse(":workspaceId/files/changes")
  async changes(
    @Param("workspaceId") workspaceId: string,
    @Query("dir") dir: unknown
  ): Promise<Observable<MessageEvent>> {
    const stream = await watchService().openChanges(
      workspaceId,
      dir,
      this.context
    );
    return new Observable<MessageEvent>((subscriber) => {
      subscriber.next({ type: "ready", data: {} });
      const off = stream.onDirsChanged((dirs) => {
        subscriber.next({ type: "change", data: { dirs: [...dirs] } });
      });
      return () => {
        off();
        stream.close();
      };
    });
  }
}
