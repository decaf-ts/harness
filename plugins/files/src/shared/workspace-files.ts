/**
 * @module harness-files/shared/workspace-files
 * @description Wire contracts of the workspace files tab and the transport seam.
 * @summary Pure types shared by the files plugin backend and the Angular
 * component: the search, change stream, download and open routes of the plugin,
 * the shapes of the core workspace file routes the transport wraps, the limits
 * of the approved doors, and {@link IWorkspaceFilesTransport}, the only way the
 * component reaches the server. No Angular and no Node type crosses this file.
 */
import type { FileOpenAction } from "./contracts";

/**
 * One entry of a workspace directory listing
 * @summary Mirrors the entries returned by `GET /workspaces/:id/files/list`;
 * `path` is workspace-relative with `/` separators.
 * @interface WorkspaceFilesListEntry
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesListEntry {
  /** Basename of the entry. */
  readonly name: string;
  /** Workspace-relative path of the entry. */
  readonly path: string;
  /** Entry type: a symlink and any other non-file, non-directory are drawn closed. */
  readonly type: "file" | "directory" | "symlink" | "other";
}

/**
 * Result of listing one workspace directory
 * @summary Wire shape of `GET /workspaces/:id/files/list`.
 * @interface WorkspaceFilesListResult
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesListResult {
  /** Workspace-relative path that was listed. */
  readonly path: string;
  /** Listing depth the server used. */
  readonly depth?: number;
  /** Entries of the directory. */
  readonly entries: readonly WorkspaceFilesListEntry[];
  /** True when the server cut the listing at its entry cap. */
  readonly truncated: boolean;
}

/**
 * One page of a workspace text file
 * @summary Wire shape of `GET /workspaces/:id/files/read`.
 * @interface WorkspaceFilesText
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesText {
  /** Workspace-relative path of the file. */
  readonly path: string;
  /** 1-based number of the first returned line. */
  readonly offset: number;
  /** Number of returned lines. */
  readonly limit: number;
  /** Total lines in the file. */
  readonly totalLines: number;
  /** Total bytes in the file. */
  readonly totalBytes: number;
  /** Text of the returned lines. */
  readonly text: string;
  /** True when the page reaches the last line. */
  readonly eof: boolean;
  /** True when the page was cut by the read bounds. */
  readonly truncated: boolean;
}

/**
 * Window options of a workspace text read
 * @interface WorkspaceFilesReadOptions
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesReadOptions {
  /** 1-based first line to read. */
  readonly offset?: number;
  /** Maximum number of lines to read. */
  readonly limit?: number;
}

/**
 * Query of one workspace-wide search
 * @interface WorkspaceFilesSearchQuery
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesSearchQuery {
  /** Non-blank query, trimmed before it is sent. */
  readonly query: string;
  /** Normalized exclusion rules, enabled rules only. */
  readonly exclude?: readonly string[];
  /** Whether hidden entries take part. */
  readonly hidden?: boolean;
  /** Whether `.gitignore` rules apply inside a git repository. */
  readonly gitignore?: boolean;
}

/**
 * One search match
 * @summary Matches are files, and the ancestor directories inferred from them.
 * @interface WorkspaceFilesSearchMatch
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesSearchMatch {
  /** Workspace-relative path with `/` separators. */
  readonly path: string;
  /** Whether the match is a file or a directory. */
  readonly type: "file" | "directory";
}

/**
 * Result of one workspace-wide search
 * @summary Wire shape of `GET /workspaces/:id/files/search`.
 * @interface WorkspaceFilesSearchResult
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesSearchResult {
  /** Trimmed query the search ran. */
  readonly query: string;
  /** Matches sorted by depth, then path. */
  readonly matches: readonly WorkspaceFilesSearchMatch[];
  /** Number of returned matches. */
  readonly count: number;
  /** True when more matches existed than the result budget allows. */
  readonly truncated: boolean;
  /** True when the walk passed its entry budget or a directory could not be read. */
  readonly incomplete: boolean;
}

/**
 * Callbacks of the change stream
 * @interface WorkspaceFilesWatchHandlers
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesWatchHandlers {
  /** Called once when the server confirms the stream is active. */
  onReady?(): void;
  /** Called for each coalesced change frame naming the directories that changed. */
  onChange(dirs: readonly string[]): void;
}

/**
 * Result of revealing a workspace path
 * @summary Wire shape of `POST /files/open` with `workspaceId` and
 * `action: "reveal"`; `path` is workspace-relative.
 * @interface WorkspaceFilesRevealResult
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesRevealResult {
  /** Always true on success. */
  readonly opened: true;
  /** Workspace-relative path that was revealed. */
  readonly path: string;
  /** Action that was applied. */
  readonly action: FileOpenAction;
  /** True when the launcher was skipped by configuration or test options. */
  readonly dryRun?: boolean;
}

/**
 * Result of launching an application on a workspace path
 * @summary Wire shape of `POST /open-with/launch-path`.
 * @interface WorkspaceFilesLaunchResult
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesLaunchResult {
  /** Always true on success. */
  readonly opened: true;
  /** Discovered application id that was launched. */
  readonly appId: string;
  /** Display name of the launched application. */
  readonly appName: string;
}

/**
 * One application discovered by the open-with plugin
 * @summary Subset of `GET /open-with/apps` the files menu needs to offer
 * `Open in <app>` (AC 19, AC 20). `kind` classifies the row: file manager,
 * terminal or editor.
 * @interface WorkspaceFilesOpenWithApp
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesOpenWithApp {
  /** Server-derived application id. */
  readonly id: string;
  /** Display name of the application. */
  readonly name: string;
  /** Application kind used to choose the fallback target. */
  readonly kind: "file-manager" | "terminal" | "editor";
  /** Authenticated icon URL, or `null` when no icon resolved. */
  readonly icon: string | null;
}

/**
 * Result of listing the applications discovered by open-with
 * @summary Wire shape of `GET /open-with/apps`.
 * @interface WorkspaceFilesAppsResult
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesAppsResult {
  /** Discovered applications in menu order. */
  readonly apps: readonly WorkspaceFilesOpenWithApp[];
}

/**
 * Failure of a transport request
 * @summary Carries the HTTP status when the server or the client knows one, so
 * the component can tell a disabled plugin (404) from a transient failure.
 * @class WorkspaceFilesRequestError
 * @extends Error
 * @memberOf module:harness-files
 */
export class WorkspaceFilesRequestError extends Error {
  /** HTTP status of the failed request, when known. */
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "WorkspaceFilesRequestError";
    this.status = status;
  }
}

/**
 * Host contract through which the workspace files tab reaches the server
 * @summary Every method is asynchronous and cancellable through an optional
 * `AbortSignal`. The default client calls the harness routes with the bearer
 * token; tests and other hosts replace it with `provideWorkspaceFilesTransport`.
 * `watch` resolves when the stream ends and rejects with a
 * {@link WorkspaceFilesRequestError} when it fails.
 * @interface IWorkspaceFilesTransport
 * @memberOf module:harness-files
 */
export interface IWorkspaceFilesTransport {
  /**
   * List one workspace directory.
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative directory (`.` is the root).
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesListResult>} the directory entries and truncation flag.
   */
  list(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesListResult>;

  /**
   * Read one page of a workspace text file.
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative file path.
   * @param {WorkspaceFilesReadOptions} [options] - line window.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesText>} the text page and its bounds.
   */
  read(
    workspaceId: string,
    path: string,
    options?: WorkspaceFilesReadOptions,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesText>;

  /**
   * Read the raw bytes of a raster image for preview.
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative image path.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<Blob>} the image bytes.
   */
  blob(workspaceId: string, path: string, signal?: AbortSignal): Promise<Blob>;

  /**
   * Search files and folders across the workspace.
   * @param {string} workspaceId - registered workspace id.
   * @param {WorkspaceFilesSearchQuery} query - trimmed query and filters.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesSearchResult>} matches and flags.
   */
  search(
    workspaceId: string,
    query: WorkspaceFilesSearchQuery,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesSearchResult>;

  /**
   * Follow the change stream of the named directories.
   * @param {string} workspaceId - registered workspace id.
   * @param {readonly string[]} dirs - workspace-relative directories (`.` is the root).
   * @param {WorkspaceFilesWatchHandlers} handlers - `ready` and `change` callbacks.
   * @param {AbortSignal} [signal] - closes the stream.
   * @returns {Promise<void>} resolves when the stream ends; rejects when it fails.
   */
  watch(
    workspaceId: string,
    dirs: readonly string[],
    handlers: WorkspaceFilesWatchHandlers,
    signal?: AbortSignal
  ): Promise<void>;

  /**
   * Download one workspace file as an attachment.
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative file path.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<Blob>} the attachment bytes.
   */
  download(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<Blob>;

  /**
   * Reveal one workspace path in the platform file manager.
   * @param {string} workspaceId - registered workspace id.
   * @param {string} path - workspace-relative path.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesRevealResult>} the reveal receipt.
   */
  reveal(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesRevealResult>;

  /**
   * Launch a discovered application on one workspace path.
   * @param {string} workspaceId - registered workspace id.
   * @param {string} appId - discovered application id.
   * @param {string} path - workspace-relative path.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesLaunchResult>} the launch receipt.
   */
  launch(
    workspaceId: string,
    appId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesLaunchResult>;

  /**
   * List the applications discovered by the open-with plugin.
   * @summary Optional so a transport that does not offer external
   * applications still satisfies the contract; the component omits
   * `Open in <app>` when the method is absent or fails.
   * @param {AbortSignal} [signal] - cancels the request.
   * @returns {Promise<WorkspaceFilesAppsResult>} discovered apps in menu order.
   */
  apps?(signal?: AbortSignal): Promise<WorkspaceFilesAppsResult>;
}

/**
 * @description Default budgets of the workspace search (approved door 1)
 * @summary `maxResults` caps returned matches, `maxEntries` caps files listed
 * by the walk, and `timeoutMs` rejects a walk that runs too long.
 * @const WORKSPACE_FILES_SEARCH_LIMITS
 * @type {Object}
 * @memberOf module:harness-files
 */
export const WORKSPACE_FILES_SEARCH_LIMITS = {
  maxResults: 512,
  maxEntries: 100000,
  timeoutMs: 30000,
} as const;

/**
 * @description Default budgets of the change stream (approved door 2)
 * @summary A stream names at most 64 directories, a workspace holds at most 8
 * concurrent streams, and change frames are coalesced over 200 ms.
 * @const WORKSPACE_FILES_CHANGE_LIMITS
 * @type {Object}
 * @memberOf module:harness-files
 */
export const WORKSPACE_FILES_CHANGE_LIMITS = {
  maxDirs: 64,
  maxStreamsPerWorkspace: 8,
  coalesceMs: 200,
} as const;

/**
 * @description Default download size limit (approved door 3)
 * @summary 32 MiB, the `maxFileBytes` default of dsh; overridable through
 * `files.download.maxBytes`.
 * @const WORKSPACE_FILES_DOWNLOAD_MAX_BYTES
 * @type {number}
 * @memberOf module:harness-files
 */
export const WORKSPACE_FILES_DOWNLOAD_MAX_BYTES = 33554432;

/**
 * @description Maximum supported workspace-relative path length
 * @summary Paths longer than this are refused before resolution (door 4).
 * @const WORKSPACE_FILES_MAX_PATH_LENGTH
 * @type {number}
 * @memberOf module:harness-files
 */
export const WORKSPACE_FILES_MAX_PATH_LENGTH = 4096;

/**
 * @description Maximum query length of the search route
 * @const WORKSPACE_FILES_MAX_QUERY_LENGTH
 * @type {number}
 * @memberOf module:harness-files
 */
export const WORKSPACE_FILES_MAX_QUERY_LENGTH = 256;

/**
 * @description Maximum number of `exclude` values of the search route
 * @const WORKSPACE_FILES_MAX_EXCLUDES
 * @type {number}
 * @memberOf module:harness-files
 */
export const WORKSPACE_FILES_MAX_EXCLUDES = 64;
