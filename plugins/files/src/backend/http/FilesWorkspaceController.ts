import "reflect-metadata";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { WorkspaceFilesSearchResult } from "../../shared/workspace-files";
import { FileSearchService } from "../services/FileSearchService";

function searchService(): FileSearchService {
  return Service.get<FileSearchService>("harness-files-search");
}

/**
 * @description REST surface of the files plugin for workspace-scoped routes
 * @summary Mounted at `/workspaces` when the files plugin is enabled, and
 * unmounted (`404`) while it is disabled. It serves the workspace files tab:
 * `GET /workspaces/:workspaceId/files/search` (and in later slices the change
 * stream and download). The core `files/list`, `files/read`, `files/raw` and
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
}
