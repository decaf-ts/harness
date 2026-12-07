import type { EventBus } from "../events/EventBus";
import type { SessionLogService } from "../session/SessionLogService";

/**
 * Persistence adapter backing a workspace registry.
 */
export type WorkspaceAdapterKind = "fs" | "ram";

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
}

/**
 * Snapshot used to seed a workspace follow stream.
 */
export interface WorkspaceBaseline {
  items: WorkspaceView[];
  workspaceIds: string[];
  archivedSessionIds: string[];
  pinnedSessionIds: string[];
  activeWorkspaceId?: string;
}

/**
 * One frame in the workspace follow stream.
 */
export type WorkspaceFollowFrame =
  | { type: "baseline"; value: WorkspaceBaseline }
  | { type: "upsert"; workspace: WorkspaceView }
  | { type: "remove"; workspaceId: string }
  | { type: "order"; workspaceIds: string[] }
  | { type: "archived"; archivedSessionIds: string[] }
  | { type: "pinned"; pinnedSessionIds: string[] }
  | { type: "active"; workspaceId?: string };

/**
 * Request to create a workspace.
 */
export interface WorkspaceCreateRequest {
  path: string;
  title?: string;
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
 * One entry in a workspace directory listing.
 */
export interface DirectoryEntry {
  name: string;
  type: WorkspaceDirectoryEntryType;
}

/**
 * Result of listing a workspace directory.
 */
export interface DirectoryListing {
  path: string;
  entries: DirectoryEntry[];
  truncated: boolean;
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
}

/**
 * Injected dependencies for the workspace registry.
 */
export interface WorkspaceRegistryDependencies {
  bus?: Pick<EventBus, "dispatch">;
  sessions?: Pick<SessionLogService, "getSession">;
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
