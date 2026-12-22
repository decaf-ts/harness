/**
 * @module harness-workspaces/ui
 * @description Client entry of the workspaces plugin (`@decaf-ts/harness-workspaces/ui`).
 */
export { WorkspaceSettings } from "../shared/models/WorkspaceSettings";
export { workspaceSettingsValues } from "../shared/settings";
export type { WorkspaceSettingsField, WorkspaceSettingsValues } from "../shared/settings";
export { WORKSPACE_SECTION } from "./helpers/settings-section";
export type { WorkspaceSettingsApi, WorkspaceSettingsStore } from "./helpers/settings-section";
