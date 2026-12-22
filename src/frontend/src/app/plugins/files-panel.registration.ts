/**
 * @module app/plugins/files-panel.registration
 * @description Workspace files right panel registration.
 * @summary Registers the files entry (`files.panel`) in the Workspace right
 * panel registry, mounting `HarnessWorkspaceFilesTab` from
 * `@decaf-ts/harness-files/ui` with the workspace inputs named in `hostInputs`.
 * Importing this module is enough to expose the Files card and tab in
 * `ngx-decaf-harness-right-panel`.
 */
import { registerRightPanelEntry } from "@harness/ui";
import type { RightPanelEntry } from "@harness/ui";
import { HarnessWorkspaceFilesTab } from "@decaf-ts/harness-files/ui";

export { HarnessWorkspaceFilesTab };

/** Files panel entry id of the Workspace right panel. */
export const FILES_PANEL_ID = "files.panel";

/** Files panel entry sort order of the Workspace right panel. */
export const FILES_PANEL_ORDER = 20;

/** Files panel entry of the Workspace right panel. */
export const FILES_PANEL_ENTRY: RightPanelEntry = {
  id: FILES_PANEL_ID,
  labelKey: "harness.workspace.rightPanel.files.label",
  descriptionKey: "harness.workspace.rightPanel.files.description",
  icon: "folder-open",
  order: FILES_PANEL_ORDER,
  registrant: "files-plugin",
  component: HarnessWorkspaceFilesTab,
  hostInputs: ["workspaceId", "workspacePath", "defaultEditor"],
  shortcut: "Mod+P",
};

registerRightPanelEntry(FILES_PANEL_ENTRY);
