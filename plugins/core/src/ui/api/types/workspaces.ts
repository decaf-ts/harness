/**
 * @description Coarse display state of one workspace session.
 * @summary `running` and `waiting` are reported by the workspace activity
 * descriptors; `idle` is the fallback for a durable-but-not-running session.
 * @typedef {("running"|"waiting"|"idle")} WorkspaceSessionActivityState
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkspaceSessionActivityState = 'running' | 'waiting' | 'idle';

/**
 * @description One reason a session counts as active for archive admission.
 * @summary Mirrors the workspace controller `workspace/session-activity`
 * vocabulary: `kind` is a provider family (`turn`, `job`, `subagent`,
 * `schedule`, …) and `items` lists per-item identities when the family has
 * them.
 * @interface WorkspaceSessionActivity
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceSessionActivity {
  kind: string;
  items?: { id: string; label?: string }[];
}

/**
 * @description One active session of a workspace, as reported by the B9
 * workspace descriptor.
 * @summary Every field beyond `sessionId` is optional so the page can fall
 * back to the durable `SessionSummary` projection when the descriptor is not
 * available (no ghost content).
 * @interface WorkspaceActiveSessionView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceActiveSessionView {
  sessionId: string;
  title?: string;
  state?: WorkspaceSessionActivityState | string;
  /** Whether a turn or provider activity currently runs. */
  running?: boolean;
  /** Whether the session waits for the person (pending question or approval). */
  waiting?: boolean;
  /** Number of pending human-input requests behind `waiting`. */
  waitingCount?: number;
  agent?: string;
  model?: string;
  updatedAt?: string | number;
  activity?: WorkspaceSessionActivity[];
}

/**
 * @description Bounded workspace header-indexing progress and limits.
 * @summary `indexConcurrency` is the maximum number of session cwd resolutions
 * in flight and `indexLimit` is the maximum number of indexed sessions; the
 * counts let the page render `indexed / indexLimit` plus in-flight work.
 * @interface WorkspaceIndexStatus
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceIndexStatus {
  indexConcurrency: number;
  indexLimit: number;
  indexed: number;
  pending: number;
  inFlight?: number;
  complete?: boolean;
}

/**
 * @description Optional workspace activity descriptor.
 * @summary Additive descriptors the workspace controller may return for a
 * workspace page. When `activeSessions` is present it is authoritative; when
 * it is absent the page derives active rows from the durable session list.
 * `archivedSessionIds` seeds the archive follow-up state and `index` drives the
 * bounded-index tag. The whole object is optional, so a controller that does
 * not expose it renders no activity surface at all.
 * @interface WorkspaceActivityView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceActivityView {
  /** Order of the reading of `activeSessions`; a `session-live` notice with a higher one is newer. */
  rev?: number;
  activeSessions?: WorkspaceActiveSessionView[];
  archivedSessionIds?: string[];
  index?: WorkspaceIndexStatus;
}

/**
 * @description A workspace session the harness UI can browse files in.
 * @summary `path` is the workspace root on disk and `sessionIds` the live
 * agent sessions attached to it.
 * @interface WorkspaceView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceView {
  workspaceId: string;
  path: string;
  title: string;
  sessionIds: string[];
  createdAt: string;
  updatedAt: string;
  /** Additive B9 activity descriptor; absent when the controller omits it. */
  activity?: WorkspaceActivityView;
}

/**
 * @description Result of archiving or unarchiving a workspace session.
 * @interface WorkspaceArchiveValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceArchiveValue {
  archivedSessionIds: string[];
}

/**
 * @description Snapshot the workspace follow stream seeds and the list loads (`GET /workspaces/baseline`)
 * @summary The registered workspaces with their activity, the workspace order, and the registry
 * marks of sessions: archived, pinned and unread.
 * @interface WorkspaceBaselineView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceBaselineView {
  items: WorkspaceView[];
  workspaceIds: string[];
  archivedSessionIds: string[];
  pinnedSessionIds: string[];
  unreadSessionIds: string[];
  activeWorkspaceId?: string;
}

/**
 * @description Result of pinning or unpinning a session in the workspace registry
 * @interface WorkspacePinValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspacePinValue {
  pinnedSessionIds: string[];
}

/**
 * @description Result of marking a session as unread or as read
 * @interface WorkspaceUnreadValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceUnreadValue {
  unreadSessionIds: string[];
}

/**
 * @description Result of renaming a session (`PATCH /sessions/:id`)
 * @interface SessionRenameValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface SessionRenameValue {
  sessionId: string;
  /** The title as the server kept it, cleaned and cut at 120 bytes. */
  title: string;
}

/**
 * @description Result of forking a session (`POST /sessions/:id/fork`)
 * @interface SessionForkValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface SessionForkValue {
  sessionId: string;
  sourceSessionId: string;
  boundarySeq: number;
}

/**
 * @description Result of deleting a conversation for good (`DELETE /sessions/:id`)
 * @interface SessionDeleteValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface SessionDeleteValue {
  sessionId: string;
  /** The requested conversation and every delegated conversation removed with it. */
  removed: string[];
}

/**
 * @description Kind of one entry in a workspace directory listing.
 * @summary `other` covers sockets, devices and anything the workspace
 * service cannot classify.
 * @typedef {('file'|'directory'|'symlink'|'other')} WorkspaceFileEntryType
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export type WorkspaceFileEntryType = 'file' | 'directory' | 'symlink' | 'other';

/**
 * @description One entry of a workspace directory listing.
 * @summary `path` is workspace-relative so clients can request it directly.
 * @interface WorkspaceDirectoryEntry
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceDirectoryEntry {
  name: string;
  path: string;
  type: WorkspaceFileEntryType;
}

/**
 * @description Result of listing one workspace directory.
 * @summary Entries are one level deep; `truncated` reports that the listing
 * was cut before covering the whole directory.
 * @interface WorkspaceDirectoryResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceDirectoryResult {
  path: string;
  depth: number;
  entries: WorkspaceDirectoryEntry[];
  truncated: boolean;
}

/**
 * @description A window of text read from one workspace file.
 * @summary Reads are bounded by `offset`/`limit`; `eof`, `totalLines` and
 * `totalBytes` let clients render scrollbars without reading the whole file.
 * @interface WorkspaceFileText
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceFileText {
  path: string;
  offset: number;
  limit: number;
  lines: number;
  text: string;
  eof: boolean;
  truncated: boolean;
  totalLines: number;
  totalBytes: number;
}

/**
 * @description Request body for registering a workspace on a real folder
 * (`POST /workspaces`).
 * @summary `path` is the folder on disk; an optional `title` overrides the
 * display name derived from the folder basename. An optional `projectId` adds
 * the folder to that project, and `null` says no project was chosen; omitted,
 * the server applies its suggestion rule to a newly created workspace.
 * @interface CreateWorkspaceRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateWorkspaceRequest {
  /** Folder path on disk that the workspace will point at. */
  path: string;
  /** Optional display title; omitted to derive one from the folder name. */
  title?: string;
  /** Project to add the folder to; `null` for no project; omitted lets the server suggest one. */
  projectId?: string | null;
}

/**
 * @description Result of registering a workspace (`POST /workspaces`).
 * @summary `created` distinguishes a newly registered workspace from an
 * existing workspace returned for the same path; `workspace` is the persisted
 * workspace view.
 * @interface WorkspaceCreateValue
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceCreateValue {
  /** Persisted workspace descriptor. */
  workspace: WorkspaceView;
  /** `true` when this request created the workspace row. */
  created: boolean;
}

/**
 * @description One entry listed by the server-side folder picker.
 * @summary `type` distinguishes navigable directories, files, and other
 * entries so the client can filter to directories.
 * @interface WorkspacePickerEntry
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspacePickerEntry {
  /** Entry basename within the listed directory. */
  name: string;
  /** Filesystem entry kind. */
  type: 'file' | 'directory' | 'other';
  /** Present and `true` when the directory holds a `.git` entry. */
  git?: boolean;
}

/**
 * @description Page of directory entries returned by the workspace folder
 * picker (`GET /workspaces/picker/list`).
 * @summary `path` is the absolute directory listed, `entries` its immediate
 * children, and `truncated` reports that the listing hit the server cap.
 * @interface WorkspacePickerListing
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspacePickerListing {
  /** Absolute path of the listed directory. */
  path: string;
  /** Immediate child entries of `path`. */
  entries: WorkspacePickerEntry[];
  /** `true` when the listing was capped and more entries exist. */
  truncated: boolean;
  /** Canonical home directory of the server, when it reports one. */
  home?: string;
}

/**
 * @description Metadata for one workspace path (`GET /workspaces/:id/files/meta`).
 * @summary `size` is bytes and `mtimeMs` is epoch milliseconds; `type` uses
 * the same classification as workspace directory entries.
 * @interface WorkspaceFileMeta
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface WorkspaceFileMeta {
  /** Workspace-relative path that was inspected. */
  path: string;
  /** Filesystem entry kind of the path. */
  type: WorkspaceFileEntryType;
  /** Size in bytes. */
  size: number;
  /** Last modification time in epoch milliseconds. */
  mtimeMs: number;
}
