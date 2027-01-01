import type { EventBus } from "../events/EventBus";
import type { SessionLogService } from "../session/SessionLogService";

/**
 * Persistence adapter backing a workspace registry.
 */
export type WorkspaceAdapterKind = "fs" | "ram";

/**
 * @description Default maximum session resolutions in flight while indexing
 * @summary Used when {@link WorkspaceRegistryConfig.indexConcurrency} is unset.
 * Each worker resolves one session through the session store at a time, so the
 * effective in-flight count is never higher than this value.
 * @constant
 * @category Workspace
 */
export const DEFAULT_WORKSPACE_INDEX_CONCURRENCY = 4;

/**
 * @description Default maximum number of sessions one bounded index run covers
 * @summary Used when {@link WorkspaceRegistryConfig.indexLimit} is unset. A run
 * resolves at most this many distinct session ids and reports the rest as
 * pending; a later run picks the remaining sessions up.
 * @constant
 * @category Workspace
 */
export const DEFAULT_WORKSPACE_INDEX_LIMIT = 200;

/**
 * Kind of entry returned by a directory listing.
 */
export type WorkspaceDirectoryEntryType = "file" | "directory" | "other";

/**
 * Kind of file entry returned by the workspace files API.
 */
export type WorkspaceFileEntryType =
  | "file"
  | "directory"
  | "symlink"
  | "other";

/**
 * Client-facing view of one workspace.
 */
export interface WorkspaceView {
  workspaceId: string;
  path: string;
  title: string;
  sessionIds: string[];
  createdAt: string;
  updatedAt: string;
  /** Task that owns this folder, when the record is the worktree of a code task. */
  taskId?: string;
  /**
   * Additive activity descriptor consumed by the workspace page. Omitted
   * entirely when neither a session store nor an event bus is configured, so a
   * bare registry exposes no activity surface (no ghost card or tag).
   */
  activity?: WorkspaceActivityView;
}

/**
 * @description Coarse display state of one workspace session
 * @summary `running` means a turn or other provider activity is executing,
 * `waiting` means the session is active but no turn runs (a pending question, a queued
 * job, a pending schedule, an idle subagent family), and `idle` marks a session
 * the workspace still accounts but which no provider currently reports.
 * @category Workspace
 */
export type WorkspaceSessionActivityState = "running" | "waiting" | "idle";

/**
 * @description One identity inside an activity family (for example one subagent
 * id)
 * @property {string} id - stable identity the provider reports.
 * @property {string} [label] - optional human label for the identity.
 * @category Workspace
 */
export interface WorkspaceSessionActivityItem {
  id: string;
  label?: string;
}

/**
 * @description One reason a session counts as active for archive admission
 * @summary Mirrors the `workspace/session-activity` provider vocabulary: `kind`
 * is a family (`turn`, `job`, `subagent`, `schedule`, ...) and `items` lists
 * per-item identities when the family has them. A provider may report the same
 * `kind` more than once; the registry merges entries by `kind` and unions their
 * `items`. The built-in `turn` family is always reported when the session log
 * says a turn is running, even without a provider.
 * @property {string} kind - activity family name.
 * @property {WorkspaceSessionActivityItem[]} [items] - per-item identities
 * inside the family.
 * @category Workspace
 */
export interface WorkspaceSessionActivity {
  kind: string;
  items?: WorkspaceSessionActivityItem[];
}

/**
 * @description Cache shared by every activity provider during one workspace activity read
 * @summary A read of many sessions passes the same scope through the activity
 * waterfall, so a provider can build a shared index once (running descendants,
 * schedules, active subagents) and answer each session from it.
 * @property {Map<string, unknown>} cache - provider-keyed values for the read.
 * @category Workspace
 */
export interface WorkspaceActivityScope {
  readonly cache: Map<string, unknown>;
}

/**
 * @description One active session of a workspace, as reported by the activity
 * descriptor
 * @property {string} sessionId - the session the entry describes.
 * @property {string} [title] - title resolved by the bounded index, when known.
 * @property {WorkspaceSessionActivityState} state - coarse display state.
 * @property {boolean} [running] - whether a turn currently runs.
 * @property {boolean} [waiting] - whether the session waits for the person (a pending
 * question or tool approval), independently of running; background work alone never sets it.
 * @property {number} [waitingCount] - number of pending human-input requests behind `waiting`.
 * @property {string} [agent] - agent the session belongs to, when known.
 * @property {string} [model] - model recorded for the session, when known.
 * @property {number} [updatedAt] - epoch milliseconds of the last session
 * update, when known.
 * @property {WorkspaceSessionActivity[]} [activity] - every active family
 * reported for the session.
 * @category Workspace
 */
export interface WorkspaceActiveSessionView {
  sessionId: string;
  title?: string;
  state: WorkspaceSessionActivityState;
  running?: boolean;
  waiting?: boolean;
  waitingCount?: number;
  agent?: string;
  model?: string;
  updatedAt?: number;
  activity?: WorkspaceSessionActivity[];
}

/**
 * @description Bounded workspace session-indexing progress and limits
 * @summary A run resolves at most `indexLimit` distinct session ids with at
 * most `indexConcurrency` resolutions in flight. `indexed` counts sessions the
 * current or last run finished, `pending` counts sessions inside the limit that
 * have not started, and `inFlight` counts resolutions currently running.
 * `complete` is true when the run has no work left. A registry without a session
 * store reports no status at all rather than a synthetic empty one.
 * @property {number} indexConcurrency - maximum session resolutions in flight.
 * @property {number} indexLimit - maximum sessions one index run covers.
 * @property {number} indexed - sessions resolved by the current/last run.
 * @property {number} pending - sessions still waiting inside the limit.
 * @property {number} inFlight - resolutions currently running.
 * @property {boolean} complete - true when no work remains for the run.
 * @category Workspace
 */
export interface WorkspaceIndexStatus {
  indexConcurrency: number;
  indexLimit: number;
  indexed: number;
  pending: number;
  inFlight: number;
  complete: boolean;
}

/**
 * @description Optional workspace activity descriptor returned to the workspace
 * page
 * @summary Everything is optional so a registry without a session store emits
 * no activity surface at all (no ghost card or tag). When the registry is
 * composed with a session store or bus, the descriptor reports the active
 * sessions, the subset of the registry archive set the workspace accounts, and
 * (with a session store) the bounded-index status. The descriptor is omitted
 * entirely when neither dependency is configured.
 * @property {WorkspaceActiveSessionView[]} [activeSessions] - sessions the
 * workspace accounts that a provider reports active.
 * @property {number} [rev] - when `activeSessions` was read, in the order of the `session-live`
 * notices: a notice with a higher number is newer. A session that is not in `activeSessions` was idle.
 * @property {string[]} [archivedSessionIds] - archived sessions of this
 * workspace.
 * @property {WorkspaceIndexStatus} [index] - bounded-index progress, present
 * only once a run has work or has indexed something.
 * @category Workspace
 */
export interface WorkspaceActivityView {
  rev?: number;
  activeSessions?: WorkspaceActiveSessionView[];
  archivedSessionIds?: string[];
  index?: WorkspaceIndexStatus;
}

/**
 * @description Caller choices for {@link WorkspaceRegistry.archiveSession}
 * @summary Also accepted by {@link WorkspaceRegistry.archiveAllSessions}, which
 * always refuses an active set because it has no `stopActivity` option.
 * @category Workspace
 */
export interface WorkspaceArchiveOptions {
  /**
   * Ask the composed providers to stop the session's running work instead of
   * refusing the archive because of it. The archive is written first, then the
   * stops are requested; running work is never awaited to settlement, and a
   * provider failure is logged without undoing the archive. Without this flag
   * an archive whose activity providers report anything throws
   * `WORKSPACE_SESSION_ACTIVE` (409) and writes nothing.
   */
  stopActivity?: boolean;
  /** Leave a pinned session as it is, which an archive otherwise unpins; used by what nobody asked for. */
  unlessPinned?: boolean;
}

/**
 * Snapshot used to seed a workspace follow stream.
 */
export interface WorkspaceBaseline {
  items: WorkspaceView[];
  workspaceIds: string[];
  archivedSessionIds: string[];
  pinnedSessionIds: string[];
  unreadSessionIds: string[];
  activeWorkspaceId?: string;
}

/**
 * @description One frame in the workspace follow stream
 * @summary `baseline` seeds a new subscriber, `upsert`/`remove`/`order` keep the
 * workspace list current, `archived`/`pinned`/`unread` publish the session sets,
 * `pinned` and `unread` also carry the session id that changed, `index` carries
 * a bounded-index status update, and `active` publishes the selected workspace.
 * Clients ignore a frame type they do not know, so new frames are additive.
 * @category Workspace
 */
export type WorkspaceFollowFrame =
  | { type: "baseline"; value: WorkspaceBaseline }
  | { type: "upsert"; workspace: WorkspaceView }
  | { type: "remove"; workspaceId: string }
  | { type: "order"; workspaceIds: string[] }
  | { type: "archived"; archivedSessionIds: string[] }
  | { type: "pinned"; pinnedSessionIds: string[]; sessionId?: string }
  | { type: "unread"; unreadSessionIds: string[]; sessionId?: string }
  /**
   * Bounded-index status after a run settles. Not emitted when no session store
   * is configured, because no run happens.
   */
  | { type: "index"; index: WorkspaceIndexStatus }
  | { type: "active"; workspaceId?: string };

/**
 * Request to create a workspace.
 */
export interface WorkspaceCreateRequest {
  path: string;
  title?: string;
  /** Task that owns the folder, when the record is the worktree of a code task. */
  taskId?: string;
  /**
   * Project to add the folder to, when the caller chooses one. `null` says the
   * caller chose no project. Absent: the server applies its suggestion rule to
   * a newly created workspace.
   */
  projectId?: string | null;
}

/**
 * Result of creating a workspace.
 */
export interface WorkspaceCreateValue {
  workspace: WorkspaceView;
  created: boolean;
}

/**
 * Result wrapping a single workspace.
 */
export interface WorkspaceValue {
  workspace: WorkspaceView;
}

/**
 * Result wrapping the new workspace order.
 */
export interface WorkspaceOrderValue {
  workspaceIds: string[];
}

/**
 * Result of deleting a workspace.
 */
export interface WorkspaceDeleteValue {
  deleted: true;
}

/**
 * Result wrapping archived session ids.
 */
export interface WorkspaceArchiveValue {
  archivedSessionIds: string[];
}

/**
 * Result wrapping pinned session ids.
 */
export interface WorkspacePinValue {
  pinnedSessionIds: string[];
}

/**
 * Result wrapping unread session ids.
 */
export interface WorkspaceUnreadValue {
  unreadSessionIds: string[];
}

/**
 * @description Result of archiving every unarchived session of one workspace
 * @summary One durable write archives every candidate and drops their pins, but
 * leaves the workspace and its accounting slots intact so each session can be
 * restored individually. The call writes nothing and throws
 * `WORKSPACE_SESSION_ACTIVE` (409) when any candidate is reported active.
 * @property {string} workspaceId - the workspace whose sessions were archived.
 * @property {string[]} archivedSessionIds - the registry-global archive set.
 * @property {string[]} archived - the ids newly archived by this call.
 * @category Workspace
 */
export interface WorkspaceArchiveAllValue {
  workspaceId: string;
  archivedSessionIds: string[];
  archived: string[];
}

/**
 * One entry in a workspace directory listing.
 */
export interface DirectoryEntry {
  name: string;
  type: WorkspaceDirectoryEntryType;
  /** Present and `true` when this directory holds a `.git` entry (a repository, worktree included). */
  git?: boolean;
}

/**
 * Result of listing a workspace directory.
 */
export interface DirectoryListing {
  path: string;
  entries: DirectoryEntry[];
  truncated: boolean;
  /** Canonical home directory, for showing paths relative to `~`. */
  home: string;
}

/**
 * Optional byte/line range for a file read.
 */
export interface WorkspaceFileRange {
  offset?: number;
  limit?: number;
}

/**
 * Text content read from a workspace file.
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
 * Metadata for a workspace file.
 */
export interface WorkspaceFileMeta {
  path: string;
  type: WorkspaceFileEntryType;
  size: number;
  mtimeMs: number;
}

/**
 * One entry in a recursive workspace directory result.
 */
export interface WorkspaceDirectoryEntry {
  name: string;
  path: string;
  type: WorkspaceFileEntryType;
}

/**
 * Result of listing a workspace directory tree.
 */
export interface WorkspaceDirectoryResult {
  path: string;
  depth: number;
  entries: WorkspaceDirectoryEntry[];
  truncated: boolean;
}

/**
 * @description Configuration for the workspace registry
 * @interface WorkspaceRegistryConfig
 * @property {Array} [allowedRoots] - Fully qualified directories a workspace
 * path must be contained in. Defaults to the current working directory, the
 * user home directory, and the OS temporary directory. Every entry must be an
 * absolute path; a workspace outside all roots is rejected with
 * `WORKSPACE_PATH_NOT_ALLOWED`, and a protected system or secret location is
 * rejected with `WORKSPACE_FORBIDDEN_ROOT` even inside an allowed root. At the
 * server edge this list is supplied from `HARNESS__WORKSPACES__ROOTS`
 * (comma separated) or indexed `HARNESS__WORKSPACES__ROOTS__<n>` variables.
 * @category Workspace
 */
export interface WorkspaceRegistryConfig {
  adapter?: WorkspaceAdapterKind;
  root?: string;
  alias?: string;
  watch?: boolean;
  allowedRoots?: readonly string[];
  /**
   * Maximum session resolutions (`getSession`) in flight while the registry
   * indexes a workspace's sessions. Defaults to
   * {@link DEFAULT_WORKSPACE_INDEX_CONCURRENCY}. Must be a positive integer;
   * any other value raises `WORKSPACE_INVALID_INDEX` (400) at initialization.
   * At the server edge this is supplied from
   * `HARNESS__WORKSPACES__INDEX_CONCURRENCY`.
   */
  indexConcurrency?: number;
  /**
   * Maximum number of sessions one bounded index run covers. Defaults to
   * {@link DEFAULT_WORKSPACE_INDEX_LIMIT}. Must be a positive integer; any other
   * value raises `WORKSPACE_INVALID_INDEX` (400) at initialization. At the
   * server edge this is supplied from `HARNESS__WORKSPACES__INDEX_LIMIT`.
   */
  indexLimit?: number;
}

/**
 * @description Injected dependencies for the workspace registry
 * @summary `bus` carries the workspace follow frames and the
 * `workspace/session-*` provider channels. `sessions` supplies the session store
 * the activity descriptor and bounded index read from: `getSession` resolves a
 * session, `isTurnRunning` reports the built-in `turn` activity family, and
 * `cancelRunningTurns` backs `stopActivity`. Without `sessions` the registry
 * reports no index and omits the activity descriptor on each workspace; without
 * either dependency the descriptor is omitted entirely (no ghost surface).
 * @category Workspace
 */
export interface WorkspaceRegistryDependencies {
  bus?: Pick<EventBus, "dispatch">;
  sessions?: Pick<
    SessionLogService,
    "getSession" | "isTurnRunning" | "cancelRunningTurns"
  > &
    Partial<
      Pick<SessionLogService, "updateSessionStatus" | "touchSession" | "isIdleBefore">
    >;
}

/**
 * Limits applied to workspace file reads and listings.
 */
export interface WorkspaceFilesConfig {
  maxReadBytes?: number;
  maxReadLines?: number;
  maxLineLength?: number;
  maxListEntries?: number;
  binaryProbeBytes?: number;
}
