import "reflect-metadata";
import { resolve } from "node:path";
import { BaseError } from "@decaf-ts/db-decorators";
import {
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import type {
  WorkspaceIndex,
} from "../../shared/contracts";
import { FilesEnvironment } from "../../shared/config";
import { effectiveIgnoreFiles } from "../../shared/defaults";
import {
  asFilesError,
  FilesDisabledError,
  FilesNotFoundError,
  FilesSearchError,
} from "../../shared/errors";
import type { WorkspaceFilesSearchResult } from "../../shared/workspace-files";
import { indexWorkspace } from "../files";
import { resolveSessionWorkspaceRoot } from "../workspace-root";
import {
  parseWorkspaceSearchParams,
  searchWorkspace,
  type WorkspaceSearchParams,
} from "../workspace-search";
import { FilesSettingsService } from "./FilesSettingsService";
import type {
  FilesSessionLog,
  FilesToolRegistry,
} from "../../shared/contracts";

/**
 * @description Input of one workspace search
 * @summary An optional `sessionId` must reference an existing durable session;
 * the optional `signal` cancels the filesystem walk.
 * @interface FileSearchRequest
 * @property {string} [sessionId] - durable session that requested the index.
 * @property {AbortSignal} [signal] - cancels the walk.
 * @memberOf module:harness-files
 */
export interface FileSearchRequest {
  /** Durable session that requested the index, if any. */
  readonly sessionId?: string;
  /** Cancels the filesystem walk. */
  readonly signal?: AbortSignal;
}

/**
 * @description Bounded workspace path search backend
 * @summary Registered as `harness-files-search`. Reads the persisted settings
 * and the server-configured workspace root, then delegates to
 * {@link indexWorkspace} with the environment bounds and effective ignore
 * rules. The model never sees file content: only path metadata is returned.
 * Throws {@link FilesDisabledError} when search or mentions are disabled,
 * {@link FilesNotFoundError} for an unknown session, and
 * {@link FilesSearchError} when no workspace root is configured.
 * @class FileSearchService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { FileSearchService } from "@decaf-ts/harness-files";
 *
 * const search = Service.get<FileSearchService>("harness-files-search");
 * const index = await search.search({ sessionId: "session-1" });
 * console.log(index.files.length, index.truncated);
 * ```
 */
@service("harness-files-search")
export class FileSearchService extends Service {
  constructor() {
    super();
  }

  /**
   * @description Index the configured workspace for the `@path` picker
   * @summary Validates that the feature is enabled, reads the persisted
   * settings, loads the optional session, resolves the session's registered
   * workspace path first and falls back to the configured workspace root, and
   * walks it within the configured file cap. The walk is cancellable and
   * unreadable subdirectories are logged instead of failing the request.
   * @param {FileSearchRequest} [request={}] - session and cancellation options.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceIndex>} the sorted entries and truncation flag.
   * @throws {FilesDisabledError} when search or `@file` is disabled.
   * @throws {FilesNotFoundError} when `request.sessionId` is unknown.
   * @throws {FilesSearchError} when no workspace root is configured.
   * @throws {Error} when the walk is aborted through `request.signal`.
   * @mermaid
   * %%{init: {'theme':'base','themeVariables':{'primaryColor':'#e3f2fd','primaryBorderColor':'#90caf9','primaryTextColor':'#1a237e','lineColor':'#78909c','secondaryColor':'#fce4ec','tertiaryColor':'#e8f5e9'}}}%%
   * sequenceDiagram
   *   autonumber
   *   participant UI as AtFileService
   *   participant C as FilesController
   *   participant S as FileSearchService
   *   participant P as FilesSettingsService
   *   participant W as indexWorkspace
   *   participant FS as node:fs
   *   UI->>C: GET /files/search?sessionId
   *   activate C
   *   C->>S: search({ sessionId }, context)
   *   activate S
   *   S->>P: get(context)
   *   activate P
   *   P-->>S: AtFileSettings
   *   deactivate P
   *   S->>S: assertSession + resolve workspace root
   *   S->>W: indexWorkspace(root, bounds, signal)
   *   activate W
   *   W->>FS: walk directories
   *   activate FS
   *   FS-->>W: entries
   *   deactivate FS
   *   W-->>S: { files, truncated }
   *   deactivate W
   *   S-->>C: WorkspaceIndex
   *   deactivate S
   *   C-->>UI: WorkspaceIndex
   *   deactivate C
   */
  async search(
    request: FileSearchRequest = {},
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceIndex> {
    const { log } = (await this.logCtx(args, "search", true)).for(this.search);
    const config = FilesEnvironment.files;
    if (!config.search.enabled) {
      throw new FilesDisabledError("at-file search is disabled");
    }
    const settings = await this.settings().get(...args);
    if (!settings.enabled) {
      throw new FilesDisabledError("at-file is disabled in settings");
    }
    let session: any;
    if (request.sessionId !== undefined) {
      session = await this.assertSession(request.sessionId, ...args);
    }
    const configured = this.tools().settings(...args).workspaceRoot;
    const workspace = await resolveSessionWorkspaceRoot(
      typeof configured === "string" ? configured : undefined,
      session
    );
    if (!workspace) {
      throw new FilesSearchError(
        "at-file requires a configured workspace root"
      );
    }
    const index = await indexWorkspace(
      workspace,
      {
        maxFiles: config.search.maxIndexedFiles,
        ignoreDirs: config.search.ignoreDirs,
        ignoreFiles: effectiveIgnoreFiles(settings, workspace),
        warn: (message) => log.warn(message),
      },
      request.signal
    );
    log.info("Indexed workspace paths", {
      workspace,
      files: index.files.length,
      truncated: index.truncated,
    });
    return index;
  }

  /**
   * @description Search files and folders across one registered workspace
   * @summary Validates the route parameters with
   * {@link parseWorkspaceSearchParams}, resolves the workspace root through
   * `harness-workspace-registry` (`requireRoot`), and delegates to
   * {@link searchWorkspace} with the approved budgets. Unlike {@link search},
   * it does not read the persisted picker settings: `files.enabled`,
   * `ignoreDirs`, the `@` ignore rules and the 5000-entry picker cap do not
   * apply. An unknown workspace propagates the registry's 404.
   * @param {string} workspaceId - registered workspace id.
   * @param {WorkspaceSearchParams} params - raw `q`, `exclude`, `hidden` and `gitignore` parameters.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceFilesSearchResult>} matches and truncation/incompleteness flags.
   * @throws {FilesValidationError} (400) when a query parameter is invalid.
   * @throws {WorkspaceError} (404) when the workspace is unknown.
   * @throws {WorkspaceSearchTimeoutError} (503) when the walk passes its deadline.
   * @throws {FilesSearchError} when the workspace registry is unavailable.
   */
  async workspaceSearch(
    workspaceId: string,
    params: WorkspaceSearchParams,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesSearchResult> {
    const { log } = (
      await this.logCtx(args, "workspaceSearch", true)
    ).for(this.workspaceSearch);
    const parsed = parseWorkspaceSearchParams(params);
    const root = await this.requireWorkspaceRoot(workspaceId);
    const result = await searchWorkspace(root, {
      ...parsed,
      warn: (message) => log.warn(message),
    });
    log.info("Searched workspace paths", {
      workspaceId,
      query: result.query,
      matches: result.count,
      truncated: result.truncated,
      incomplete: result.incomplete,
    });
    return result;
  }

  /**
   * @description Resolve a registered workspace id to its canonical root
   * @summary Calls `requireRoot` on `harness-workspace-registry`, which
   * re-resolves the stored path with `realpath` and re-applies the allowed and
   * forbidden root checks. An unknown id propagates the registry's 404.
   * @param {string} workspaceId - registered workspace id.
   * @returns {Promise<string>} the canonical absolute workspace root.
   * @throws {WorkspaceError} when the id is unknown or the root is refused.
   * @throws {FilesSearchError} when the workspace registry service is unavailable.
   */
  private async requireWorkspaceRoot(workspaceId: string): Promise<string> {
    let registry: { requireRoot(id: string): Promise<string> };
    try {
      registry = Service.get("harness-workspace-registry") as unknown as {
        requireRoot(id: string): Promise<string>;
      };
    } catch (error: unknown) {
      throw asFilesError(
        error,
        "workspace search requires the workspace registry",
        "FilesSearchError"
      );
    }
    if (typeof workspaceId !== "string" || workspaceId.trim().length === 0) {
      throw new FilesNotFoundError("A workspace id is required");
    }
    try {
      return resolve(await registry.requireRoot(workspaceId.trim()));
    } catch (error: unknown) {
      if (error instanceof BaseError) throw error;
      throw asFilesError(
        error,
        `Cannot resolve workspace "${workspaceId}"`,
        "FilesSearchError"
      );
    }
  }

  /**
   * @description Resolve the server-configured workspace root
   * @summary Reads `workspaceRoot` from the harness tool registry and returns
   * it as an absolute path. The root always comes from server configuration;
   * no client-supplied path is trusted.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {string} the absolute workspace root.
   * @throws {FilesSearchError} when no workspace root is configured.
   */
  workspace(...args: MaybeContextualArg<any>): string {
    const configured = this.tools().settings(...args).workspaceRoot;
    if (typeof configured === "string" && configured.length > 0) {
      return resolve(configured);
    }
    throw new FilesSearchError(
      "at-file requires a configured workspace root"
    );
  }

  /**
   * @description Validate and load the session that requested a file search.
   * @summary Rejects blank ids with {@link FilesNotFoundError} and wraps
   * unknown-session failures in the same error type while preserving an
   * already-typed error.
   * @param {string} sessionId - the durable session id to load.
   * @param {...MaybeContextualArg<any>} args - trailing decaf context arguments.
   * @returns {Promise<any>} the loaded session record.
   * @throws {FilesNotFoundError} when the id is empty or the session is unknown.
   * @method
   */
  private async assertSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<any> {
    if (typeof sessionId !== "string" || sessionId.length === 0) {
      throw new FilesNotFoundError("A session id is required");
    }
    try {
      return await this.sessions().getSession(sessionId, ...args);
    } catch (error: unknown) {
      if (error instanceof FilesNotFoundError) throw error;
      throw new FilesNotFoundError(
        `Unknown session "${sessionId}"`
      );
    }
  }

  private settings(): FilesSettingsService {
    return Service.get<FilesSettingsService>("harness-files-settings");
  }

  private tools(): FilesToolRegistry {
    try {
      return (Service.get("harness-tools") as unknown) as FilesToolRegistry;
    } catch (error: unknown) {
      throw asFilesError(
        error,
        "at-file requires the harness tool registry",
        "FilesSearchError"
      );
    }
  }

  private sessions(): FilesSessionLog {
    try {
      return (Service.get("harness-sessions") as unknown) as FilesSessionLog;
    } catch (error: unknown) {
      throw asFilesError(
        error,
        "at-file requires the harness session log",
        "FilesSearchError"
      );
    }
  }
}
