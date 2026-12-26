/**
 * @module harness-files/shared/workspace-files
 * @description Wire contracts of the workspace files tab and the transport seam.
 * @summary Pure types shared by the files plugin backend and the Angular
 * component: the search, change stream, download and open routes of the plugin,
 * the shapes of the core workspace file routes the transport wraps, the limits
 * of the approved doors, and {@link IWorkspaceFilesTransport}, the only way the
 * component reaches the server. No Angular and no Node type crosses this file.
 */
import type {
  AtFileSettings,
  AtFileSettingsUpdate,
  FileOpenAction,
} from "./contracts";
import type { FileQuote } from "./quotes";
import type {
  WorkspaceFilesGitBlame,
  WorkspaceFilesGitCode,
  WorkspaceFilesGitLines,
  WorkspaceFilesGitStatus,
} from "@decaf-ts/harness-git/shared";

export type {
  WorkspaceFilesGitBlame,
  WorkspaceFilesGitCode,
  WorkspaceFilesGitLines,
  WorkspaceFilesGitStatus,
};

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
 * One row of the plugin tree route
 * @summary `type` is the type of the link target for a link. `compact` marks a
 * folder with exactly one visible child that is a folder.
 * @interface WorkspaceFilesTreeEntry
 * @memberOf module:harness-files
 */
export interface WorkspaceFilesTreeEntry {
  readonly name: string;
  /** Workspace-relative path with `/` separators. */
  readonly path: string;
  readonly type: "file" | "directory" | "other";
  /** True when the name starts with `.`. */
  readonly hidden: boolean;
  /** True for a symbolic link. */
  readonly link?: boolean;
  /** True for a link whose target is missing. */
  readonly broken?: boolean;
  readonly compact?: boolean;
}

/** Wire shape of `GET /workspaces/:id/files/tree`. */
export interface WorkspaceFilesTreeResult {
  readonly path: string;
  readonly entries: readonly WorkspaceFilesTreeEntry[];
  /** True when the folder holds more than {@link WORKSPACE_FILES_TREE_MAX_ENTRIES}. */
  readonly truncated: boolean;
}

/** Encodings a workspace text file is read and written in. */
export type WorkspaceFilesEncoding =
  | "utf8"
  | "utf8-bom"
  | "utf16le"
  | "utf16le-bom"
  | "utf16be"
  | "utf16be-bom"
  | "utf32le-bom"
  | "utf32be-bom"
  | "gbk"
  | "gb18030";

/** Line ending of a file as read. */
export type WorkspaceFilesEol = "lf" | "crlf" | "mixed";

/**
 * Wire shape of `GET /workspaces/:id/files/content`. `content` (with its own
 * line endings), `encoding` and `eol` are present for `text` only; `version` is
 * the SHA-256 of the bytes on disk, empty for `too-large`.
 */
export interface WorkspaceFilesContent {
  readonly path: string;
  readonly kind: "text" | "binary" | "too-large";
  readonly content?: string;
  readonly version: string;
  readonly encoding?: WorkspaceFilesEncoding;
  readonly eol?: WorkspaceFilesEol;
  readonly size: number;
  /** False when the server cannot write the file. */
  readonly writable: boolean;
}

/** Wire shape of `POST /workspaces/:id/files/preview`. */
export interface WorkspaceFilesPreview {
  /** Address of the file, relative to the server, under a short-lived ticket. */
  readonly url: string;
}

/** Wire shape of `GET /workspaces/:id/files/content/page`; offsets are bytes. */
export interface WorkspaceFilesPage {
  readonly text: string;
  readonly offset: number;
  readonly nextOffset: number;
  readonly eof: boolean;
  readonly size: number;
  readonly encoding: WorkspaceFilesEncoding;
}

/** Wire shape of a successful `PUT /workspaces/:id/files/content`. */
export interface WorkspaceFilesSaveResult {
  readonly path: string;
  readonly version: string;
  readonly size: number;
  readonly encoding: WorkspaceFilesEncoding;
  readonly eol: "lf" | "crlf";
}

/**
 * @description Line ending a save uses for a text
 * @summary CRLF only when CRLF pairs outnumber bare LFs, over the whole text.
 * The server applies it to the file on disk; the view uses it to announce what a
 * mixed file will become.
 * @param {string} text - decoded file text.
 * @returns {"lf" | "crlf"} the majority line ending.
 */
export function dominantEol(text: string): "lf" | "crlf" {
  const lines = text.split("\n").length - 1;
  const crlf = text.split("\r\n").length - 1;
  return crlf > lines - crlf ? "crlf" : "lf";
}

/** Entry created by `POST /workspaces/:id/files/create`. */
export interface WorkspaceFilesCreated {
  readonly path: string;
  readonly kind: "file" | "directory";
}

/** Path answered by the rename and delete routes. */
export interface WorkspaceFilesPathResult {
  readonly path: string;
}

/** Wire shape of a successful `POST /workspaces/:id/files/upload`. */
export interface WorkspaceFilesUploadResult {
  readonly path: string;
  readonly size: number;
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

  /** List one folder through the plugin (patterns of the settings applied). */
  tree(workspaceId: string, path: string, signal?: AbortSignal): Promise<WorkspaceFilesTreeResult>;

  /** Read one file with its version and format. */
  content(workspaceId: string, path: string, signal?: AbortSignal): Promise<WorkspaceFilesContent>;

  /** Address of the sandboxed preview of a saved file; absent without the plugin. */
  preview?(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesPreview>;
  /** Read one page of a large text file, from a byte offset. */
  page(
    workspaceId: string,
    path: string,
    offset: number,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesPage>;

  /**
   * Save the text of a file read as `version`; rejects with status 409 when the
   * bytes on disk changed since.
   */
  save(
    workspaceId: string,
    path: string,
    text: string,
    version: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesSaveResult>;

  /** Create an empty file or a folder. */
  create(
    workspaceId: string,
    path: string,
    kind: "file" | "directory",
    signal?: AbortSignal
  ): Promise<WorkspaceFilesCreated>;

  /** Rename an entry inside its folder; a link is renamed, not its target. */
  rename(
    workspaceId: string,
    path: string,
    name: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesPathResult>;

  /** Delete an entry permanently; a link is removed, not its target. */
  remove(workspaceId: string, path: string, signal?: AbortSignal): Promise<WorkspaceFilesPathResult>;

  /** Upload one file; without `replace` an existing name rejects with status 409. */
  upload(
    workspaceId: string,
    path: string,
    body: Blob,
    replace: boolean,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesUploadResult>;

  /** Open one path with the default application of the server machine. */
  openDefault(
    workspaceId: string,
    path: string,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesRevealResult>;

  /** Git state of the workspace files. */
  gitStatus(workspaceId: string, signal?: AbortSignal): Promise<WorkspaceFilesGitStatus>;

  /** Changed lines of one file against the last commit. */
  gitLines(workspaceId: string, path: string, signal?: AbortSignal): Promise<WorkspaceFilesGitLines>;

  /** Who last changed one line; `null` when git cannot tell. */
  gitBlame(
    workspaceId: string,
    path: string,
    line: number,
    signal?: AbortSignal
  ): Promise<WorkspaceFilesGitBlame | null>;

  /** Read the files settings. */
  settings(signal?: AbortSignal): Promise<AtFileSettings>;

  /** Save one files setting and return the settings after it. */
  saveSetting(update: AtFileSettingsUpdate, signal?: AbortSignal): Promise<AtFileSettings>;

  /**
   * Chips kept for a session, oldest first. Optional: without it chips live in
   * memory only.
   */
  quotes?(sessionId: string, signal?: AbortSignal): Promise<readonly FileQuote[]>;

  /** Replace the chips of a session; an empty list removes them. */
  saveQuotes?(
    sessionId: string,
    quotes: readonly FileQuote[],
    signal?: AbortSignal
  ): Promise<readonly FileQuote[]>;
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
 * @description What a page listens to for one folder of a workspace
 * @summary The name of the files source of the updates entry; an item of it is
 * {@link workspaceFolderId}.
 * @const WORKSPACE_FOLDER_UPDATES
 * @type {string}
 * @memberOf module:harness-files
 */
export const WORKSPACE_FOLDER_UPDATES = "WorkspaceFolder";

/**
 * @description The item of one folder
 * @param {string} workspaceId - registered workspace id.
 * @param {string} dir - workspace-relative folder, `.` for the root.
 * @returns {string} the item id.
 * @function workspaceFolderId
 * @memberOf module:harness-files
 */
export function workspaceFolderId(workspaceId: string, dir: string): string {
  return JSON.stringify([workspaceId, dir]);
}

/**
 * @description Reads an item of one folder
 * @param {string} id - text written by {@link workspaceFolderId}.
 * @returns {Object|undefined} the workspace and the folder, or nothing for any other text.
 * @function parseWorkspaceFolderId
 * @memberOf module:harness-files
 */
export function parseWorkspaceFolderId(
  id: string
): { workspaceId: string; dir: string } | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(id);
  } catch {
    return undefined;
  }
  if (!Array.isArray(raw) || raw.length !== 2) return undefined;
  const [workspaceId, dir] = raw as unknown[];
  return typeof workspaceId === "string" && typeof dir === "string"
    ? { workspaceId, dir }
    : undefined;
}

/**
 * @description Default budgets of the folder watches
 * @summary A list of directories has at most 64, a workspace holds at most 1024
 * watched folders (each one shared by all the pages that show it), and changes
 * are coalesced over 200 ms.
 * @const WORKSPACE_FILES_CHANGE_LIMITS
 * @type {Object}
 * @memberOf module:harness-files
 */
export const WORKSPACE_FILES_CHANGE_LIMITS = {
  maxDirs: 64,
  maxStreamsPerWorkspace: 1024,
  coalesceMs: 200,
} as const;

/**
 * @description Default download size limit (approved door 3)
 * @summary 32 MiB, the default file limit; overridable through
 * `files.download.maxBytes`.
 * @const WORKSPACE_FILES_DOWNLOAD_MAX_BYTES
 * @type {number}
 * @memberOf module:harness-files
 */
export const WORKSPACE_FILES_DOWNLOAD_MAX_BYTES = 33554432;

/** Entries one tree listing returns before `truncated`. */
export const WORKSPACE_FILES_TREE_MAX_ENTRIES = 1000;

/** Largest file that opens in the editor (door 2). */
export const WORKSPACE_FILES_EDITABLE_MAX_BYTES = 5242880;

/** Bytes of one page of a large file (door 2). */
export const WORKSPACE_FILES_PAGE_BYTES = 131072;

/** Largest save body, the text in UTF-8 (door 5). */
export const WORKSPACE_FILES_SAVE_MAX_BYTES = 8388608;

/** Largest uploaded file (door 4). */
export const WORKSPACE_FILES_UPLOAD_MAX_BYTES = 134217728;

/** Longest one git call may take. */
export const WORKSPACE_FILES_GIT_TIMEOUT_MS = 10000;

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
