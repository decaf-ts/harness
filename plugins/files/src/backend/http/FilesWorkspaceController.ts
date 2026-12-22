import "reflect-metadata";
import { pipeline } from "node:stream/promises";
import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  Sse,
} from "@nestjs/common";
import type { MessageEvent } from "@nestjs/common";
import { Observable } from "rxjs";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { WorkspaceFilesSearchResult } from "../../shared/workspace-files";
import { FileOpenService } from "../services/FileOpenService";
import { FileSearchService } from "../services/FileSearchService";
import { FileWatchService } from "../services/FileWatchService";

function searchService(): FileSearchService {
  return Service.get<FileSearchService>("harness-files-search");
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
 * `GET /workspaces/:workspaceId/files/search`, `GET
 * /workspaces/:workspaceId/files/changes` (SSE) and `GET
 * /workspaces/:workspaceId/files/download`. The core `files/list`, `files/read`, `files/raw` and
 * `files/meta` routes live in `src/server` and are not touched here. Every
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
   * @throws {FilesStreamLimitError} (429) when the workspace holds 8 streams.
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
