import "reflect-metadata";
import { Body, Controller, Get, Post, Put, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type {
  AtFileSettings,
  AtFileSettingsUpdate,
  FileOpenRequest,
  FileOpenResult,
  WorkspaceIndex,
} from "../../shared/contracts";
import { FilesValidationError } from "../../shared/errors";
import { FileOpenService } from "../services/FileOpenService";
import { FileSearchService } from "../services/FileSearchService";
import { FilesSettingsService } from "../services/FilesSettingsService";

function searchService(): FileSearchService {
  return Service.get<FileSearchService>("harness-files-search");
}

function settingsService(): FilesSettingsService {
  return Service.get<FilesSettingsService>("harness-files-settings");
}

function openService(): FileOpenService {
  return Service.get<FileOpenService>("harness-files-open");
}

/**
 * @description REST surface for the files plugin
 * @summary Mounted at `/files` when `files.surface.enabled` is true. The routes
 * let the Angular picker and settings panel index the server-configured
 * workspace and read or update the persisted settings. Every handler delegates
 * to a decaf service with the injected request context, so authorization and
 * logging use the same path as the rest of the harness.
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
    "Serves the files REST API for workspace search, settings, and file opening.";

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
   * @description Read the resolved files settings
   * @returns {Promise<AtFileSettings>} the current settings.
   */
  @Get("settings")
  settings(): Promise<AtFileSettings> {
    return settingsService().get(this.context);
  }

  /**
   * @description Apply one settings update
   * @summary Rejects a body without `field` or `value` before delegating;
   * per-field validation happens in {@link FilesSettingsService.update}.
   * @param {AtFileSettingsUpdate} body - the single field mutation to apply.
   * @returns {Promise<AtFileSettings>} the settings after the update.
   * @throws {FilesValidationError} when `field` or `value` is missing.
   */
  @Put("settings")
  updateSettings(
    @Body() body: AtFileSettingsUpdate
  ): Promise<AtFileSettings> {
    if (!body || typeof body !== "object" || !("field" in body)) {
      throw new FilesValidationError(
        "A files settings update requires a field and value"
      );
    }
    if (!("value" in body)) {
      throw new FilesValidationError(
        "A files settings update requires a value"
      );
    }
    return settingsService().update(body, this.context);
  }

  @Post("open")
  open(@Body() body: FileOpenRequest): Promise<FileOpenResult> {
    return openService().open(body, this.context);
  }
}
