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
export { DcfHarnessWorkspacesPanesComponent } from "./components/panes/panes.component";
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
} from "./components/list/harness-session-list.model";
export { DcfHarnessWorkspacesListComponent } from "./components/list/list.component";
export { DcfHarnessWorkspacesActionsComponent } from "./components/actions/actions.component";
export { DcfHarnessWorkspacesArchiveDialogComponent } from "./components/archive-dialog/archive-dialog.component";
export { DcfHarnessWorkspacesConversationsComponent } from "./components/conversations/conversations.component";
export { DcfHarnessWorkspacesDeleteDialogComponent } from "./components/delete-dialog/delete-dialog.component";
export { DcfHarnessWorkspacesFilterComponent } from "./components/filter/filter.component";
export { DcfHarnessWorkspacesPinnedComponent } from "./components/pinned/pinned.component";
export { DcfHarnessWorkspacesFolderComponent } from "./components/folder/folder.component";
export { DcfHarnessWorkspacesOnboardingComponent } from "./components/onboarding/onboarding.component";
export {
  DcfHarnessWorkspacesOnboardingService,
  ONBOARDING_WORKSPACE_CREATING_KEY,
  onboardingFolderName,
} from "./services/onboarding.service";
export type { OnboardingWorkspaceError } from "./services/onboarding.service";
export { DcfHarnessWorkspacesRenameDialogComponent } from "./components/rename-dialog/rename-dialog.component";
export { DcfHarnessWorkspacesRowComponent } from "./components/row/row.component";
export { DcfHarnessWorkspacesSidebarComponent } from "./components/sidebar/sidebar.component";
export { applyLiveNotice, noticeReadsSession } from "./helpers/workspace-session-notices";
export type { SessionLiveStates } from "./helpers/workspace-session-notices";
export { DcfHarnessWorkspacesBottomComponent } from "./components/bottom/bottom.component";
export { WORKSPACE_BOTTOM_KEY, registerWorkspaceBottomEntry, workspaceBottomEntry } from "./components/bottom/bottom.registry";
export type { WorkspaceBottomEntry } from "./components/bottom/bottom.registry";
export { DcfHarnessWorkspacesFirstComponent } from "./components/first/first.component";
export { DcfHarnessNewWorkspaceDialogComponent } from "./components/harness-new-workspace-dialog/harness-new-workspace-dialog.component";
export { HarnessWorkspaceApprovalSelectorComponent } from "./components/harness-workspace-approval-selector/harness-workspace-approval-selector.component";
export { HarnessWorkspaceTopbarHostComponent } from "./components/harness-workspace-topbar-host/harness-workspace-topbar-host.component";
export { registerWorkspaceTopbarEntry, workspaceTopbarEntries } from "./components/harness-workspace-topbar-host/workspace-topbar.registry";
export type { WorkspaceTopbarEntry } from "./components/harness-workspace-topbar-host/workspace-topbar.registry";
export { HarnessWorkspaceTopbarComponent } from "./components/harness-workspace-topbar/harness-workspace-topbar.component";
export { HarnessWorkspacesList } from "./components/harness-workspaces-list/harness-workspaces-list.component";
export { HarnessWorkspaceCardComponent } from "./components/harness-workspaces-list/harness-workspaces-card.component";
export { HarnessWorkspaceSessionPage } from "./undrawn/harness-workspace-session/harness-workspace-session.page";
export { HarnessWorkspacesPage } from "./undrawn/harness-workspaces-page/harness-workspaces-page.component";
export { DcfHarnessWorkspacesViewComponent } from "./components/view/view.component";
export { DcfHarnessWorkspacesProjectsComponent } from "./components/projects/projects.component";
export { ProjectsLayoutModel } from "./layout/ProjectsLayoutModel";
export { DcfHarnessWorkspacesChecksComponent } from "./components/checks/checks.component";
export { ChecksLayoutModel } from "./layout/ChecksLayoutModel";
export { DcfHarnessWorkspacesArchivedComponent } from "./components/archived/archived.component";
export { ArchivedLayoutModel } from "./layout/ArchivedLayoutModel";
