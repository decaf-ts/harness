/**
 * @module app/plugins/files-panel.registration
 * @description Workspace files right panel registration.
 * @summary Registers the files entry (`files.panel`) in the Workspace right
 * panel registry, mounting `HarnessWorkspaceFilesTab` from
 * `@decaf-ts/harness-files/ui`, loaded with its first tab, with the workspace inputs named in `hostInputs`.
 * Importing this module is enough to expose the Files card and tab in
 * `ngx-decaf-harness-right-panel`.
 */
import { registerRightPanelEntry } from "@harness/ui";
import type { RightPanelEntry } from "@harness/ui";
import { isFileUnsaved } from "@decaf-ts/harness-files/ui/shell";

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
  loadComponent: () => import("@decaf-ts/harness-files/ui").then((ui) => ui.HarnessWorkspaceFilesTab),
  hostInputs: ["workspaceId", "workspacePath", "defaultEditor", "savedState", "saveState"],
  shortcut: "Mod+P",
  // The tab of one file has it as key; the files tab keeps the file it shows in place.
  unsaved: (key, { workspaceId, workspacePath, state }) => {
    const path = key ?? (state as { path?: string } | undefined)?.path;
    return !!path && isFileUnsaved(`${workspacePath || workspaceId}::${path}`);
  },
  pluginId: "files",
  settingsKey: "files",
};

registerRightPanelEntry(FILES_PANEL_ENTRY);
