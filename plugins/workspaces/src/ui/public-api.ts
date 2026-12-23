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
export { DcfHarnessWorkspacesChatComponent, CHAT_WIDTH_STORAGE_KEY } from "./components/chat/chat.component";
