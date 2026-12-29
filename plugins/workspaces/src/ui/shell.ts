/**
 * @module harness-workspaces/ui/shell
 * @description What the application needs from the workspaces plugin at start
 * (`@decaf-ts/harness-workspaces/ui/shell`).
 * @summary Nothing here may import a component.
 */
export { WorkspacesPlugin } from "./plugin";
export { openTurnStart, sessionTranscript } from "./helpers/harness-session-transcript";
export {
  archiveActivityFromError,
  buildWorkspaceSessionRows,
  isActiveArchiveConflict,
  mergeArchivedSessionIds,
  normalizeActivityState,
  summarizeWorkspaceIndex,
  withoutArchivedSessionId,
} from "./helpers/workspace-activity-model";
export type { WorkspaceIndexSummary, WorkspaceSessionRow } from "./helpers/workspace-activity-model";
export { parsePatchFiles, projectWorkspaceSession } from "./helpers/workspace-session-model";
export type {
  WorkspaceChangedFile,
  WorkspaceCheckResult,
  WorkspaceDiffRow,
  WorkspaceSessionProjection,
  WorkspaceTranscriptBlock,
  WorkspaceTranscriptMessage,
} from "./helpers/workspace-session-model";
export { leaveWorkspaceGuard } from "./services/leave-workspace.guard";
export { registerWorkspaceBranchEntry, workspaceBranchEntry } from "./services/workspace-branch.registry";
export type { WorkspaceBranchEntry } from "./services/workspace-branch.registry";
export { registerWorkspaceWorktreeEntry, workspaceWorktreeEntry } from "./services/workspace-worktree.registry";
export type { WorkspaceWorktreeEntry } from "./services/workspace-worktree.registry";
export { WorkspaceService } from "./services/workspace.service";
export { DcfHarnessConversationService } from "./services/conversation.service";
export { DcfHarnessDraftsService } from "./services/drafts.service";
export { DcfHarnessPanesService } from "./services/panes.service";
export type { WorkspaceAutoCompact } from "./services/conversation.service";
export type { WorkspaceTab } from "./services/workspace.service";
export { workspaceSettingsValues } from "../shared/settings";
export type { WorkspaceSettingsField, WorkspaceSettingsValues } from "../shared/settings";