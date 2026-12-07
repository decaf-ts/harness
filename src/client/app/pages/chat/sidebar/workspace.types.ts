export interface WorkspaceView {
  workspaceId: string;
  path: string;
  title: string;
  sessionIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceBaseline {
  items: WorkspaceView[];
  workspaceIds: string[];
  archivedSessionIds: string[];
  pinnedSessionIds: string[];
  activeWorkspaceId?: string;
}

export interface WorkspaceCreateValue {
  workspace: WorkspaceView;
  created: boolean;
}

export interface WorkspaceValue {
  workspace: WorkspaceView;
}

export type WorkspaceEntryType = "file" | "directory" | "symlink" | "other";

export interface WorkspaceDirectoryEntry {
  name: string;
  path: string;
  type: WorkspaceEntryType;
}

export interface WorkspaceDirectoryResult {
  path: string;
  depth: number;
  entries: WorkspaceDirectoryEntry[];
  truncated: boolean;
}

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

export interface WorkspaceFileMeta {
  path: string;
  type: WorkspaceEntryType;
  size: number;
  mtimeMs: number;
}

export interface DirectoryEntry {
  name: string;
  type: "file" | "directory" | "other";
}

export interface DirectoryListing {
  path: string;
  entries: DirectoryEntry[];
  truncated: boolean;
}

export interface WorkspaceFileRange {
  offset?: number;
  limit?: number;
}

export interface WorkspaceTreeNode {
  name: string;
  path: string;
  type: WorkspaceEntryType;
  depth: number;
  expanded: boolean;
  loading: boolean;
  error?: string;
  children: WorkspaceTreeNode[];
}

export interface WorkspaceTreeRow {
  node: WorkspaceTreeNode;
  depth: number;
}

export interface WorkspaceReorderRequest {
  workspaceId: string;
  beforeWorkspaceId?: string;
}
