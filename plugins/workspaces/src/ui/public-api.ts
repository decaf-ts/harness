/**
 * @module harness-workspaces/ui
 * @description Client entry of the workspaces plugin (`@decaf-ts/harness-workspaces/ui`).
 */
export { WorkspaceSettings } from "../shared/models/WorkspaceSettings";
export { workspaceSettingsValues } from "../shared/settings";
export type { WorkspaceSettingsField, WorkspaceSettingsValues } from "../shared/settings";
export { DcfHarnessWorkspacesApprovalPinComponent } from "./components/approval-pin/approval-pin.component";
export { WORKSPACE_SECTION } from "./helpers/settings-section";
export type { WorkspaceSettingsApi, WorkspaceSettingsStore } from "./helpers/settings-section";
export { DcfHarnessWorkspacesChatComponent } from "./components/chat/chat.component";
export { DcfHarnessWorkspacesConnectorsComponent } from "./components/connectors/connectors.component";
export { DcfHarnessWorkspacesTasksComponent } from "./components/tasks/tasks.component";
export { SESSION_INFO_TRANSPORT, provideSessionInfoTransport } from "./transport/session-info.transport";
export type { SessionInfoTransport } from "./transport/session-info.transport";
export { DcfHarnessWorkspacesConversationComponent } from "./components/conversation/conversation.component";
export { DcfHarnessWorkspacesEnvironmentComponent } from "./components/environment/environment.component";
export { DcfHarnessWorkspacesInfoComponent } from "./components/info/info.component";
export { DcfHarnessWorkspacesInfoEntriesComponent } from "./components/info-entries/info-entries.component";
export type {
  IHarnessSessionGroup,
  IHarnessSessionListSession,
  IHarnessSessionRow,
  RelativeTimeBucket,
} from "./components/harness-workspace-sessions-list/harness-session-list.model";
export { HarnessWorkspaceSessionsList } from "./components/harness-workspace-sessions-list/harness-workspace-sessions-list.component";
export { HarnessWorkspaceSidebarComponent } from "./components/harness-workspace-sidebar/harness-workspace-sidebar.component";
export { DcfHarnessWorkspacesActionsComponent } from "./components/actions/actions.component";
export { DcfHarnessWorkspacesArchiveDialogComponent } from "./components/archive-dialog/archive-dialog.component";
export { DcfHarnessWorkspacesConversationsComponent } from "./components/conversations/conversations.component";
export { DcfHarnessWorkspacesFilterComponent } from "./components/filter/filter.component";
export { DcfHarnessWorkspacesPinnedComponent } from "./components/pinned/pinned.component";
export { DcfHarnessWorkspacesFolderComponent } from "./components/folder/folder.component";
export { DcfHarnessWorkspacesRowComponent } from "./components/row/row.component";
export { WorkspaceSidebarHostComponent } from "./components/workspace-sidebar-host/workspace-sidebar-host.component";
export { applyLiveNotice, noticeReadsSession } from "./helpers/workspace-session-notices";
export type { SessionLiveStates } from "./helpers/workspace-session-notices";
