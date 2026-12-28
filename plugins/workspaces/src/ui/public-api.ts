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
export { DcfHarnessWorkspacesFolderBrowserComponent } from "./components/folder-browser/folder-browser.component";
export { DcfHarnessWorkspacesOnboardingComponent } from "./components/onboarding/onboarding.component";
export { DcfHarnessWorkspacesOnboardingSettingsComponent } from "./components/onboarding-settings/onboarding-settings.component";
export {
  DcfHarnessWorkspacesOnboardingService,
  ONBOARDING_APPROVAL_MODES,
  ONBOARDING_DEFAULT_APPROVAL_MODE,
  ONBOARDING_WORKSPACE_CREATING_KEY,
  onboardingFolderName,
} from "./services/onboarding.service";
export { DcfHarnessWorkspacesOnboardingSettingsService } from "./services/onboarding-settings.service";
export type { OnboardingApprovalMode, OnboardingWorkspaceError } from "./services/onboarding.service";
export { DcfHarnessWorkspacesRenameDialogComponent } from "./components/rename-dialog/rename-dialog.component";
export { DcfHarnessWorkspacesRowComponent } from "./components/row/row.component";
export { DcfHarnessWorkspacesSidebarComponent } from "./components/sidebar/sidebar.component";
export { applyLiveNotice, noticeReadsSession } from "./helpers/workspace-session-notices";
export type { SessionLiveStates } from "./helpers/workspace-session-notices";
export { DcfHarnessWorkspacesBottomComponent } from "./components/bottom/bottom.component";
export { WORKSPACE_BOTTOM_KEY, registerWorkspaceBottomEntry, workspaceBottomEntry } from "./components/bottom/bottom.registry";
export type { WorkspaceBottomEntry } from "./components/bottom/bottom.registry";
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
