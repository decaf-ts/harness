/**
 * @module harness-files/ui/panels
 * @description What the files plugin adds to the application, declared with `@panel`.
 * @summary `FilesPlugin` lists these classes and each host draws the slots it has. `components` holds the loader of the
 * component, so the tab is downloaded when it is first drawn. Nothing here may import a component.
 */
import type { RightPanelEntry } from "@decaf-ts/harness-side-panel/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { isFileUnsaved } from "./helpers/buffers";

/** Files tab of the right panel. */
export const FILES_PANEL_ID = "files.panel";

/** The Files card and tab. */
@panel({
  id: FILES_PANEL_ID,
  pluginId: "files",
  slot: "sidebar.right.pane.tab",
  title: "harness.workspace.rightPanel.files.label",
  description: "harness.workspace.rightPanel.files.description",
  order: 20,
  component: "HarnessWorkspaceFilesTab",
  props: {
    icon: "folder-open",
    settingsKey: "files",
    shortcut: "Mod+P",
    hostInputs: ["workspaceId", "workspacePath", "savedState", "saveState", "split", "setSplit"],
  },
})
export class FilesPanel {
  static readonly components = {
    HarnessWorkspaceFilesTab: () => import("./components/tab/tab.component").then((m) => m.HarnessWorkspaceFilesTab),
  };

  static readonly hooks: Pick<RightPanelEntry, "unsaved"> = {
    // The tab of one file has it as key; the files tab keeps the file it shows in place.
    unsaved: (key, { workspaceId, workspacePath, state }) => {
      const path = key ?? (state as { path?: string } | undefined)?.path;
      return !!path && isFileUnsaved(`${workspacePath || workspaceId}::${path}`);
    },
  };
}

/** The file tree as the other view of the side menu of the Workspace: the same component as the tab. */
@panel({
  id: "files.sidebar",
  pluginId: "files",
  slot: "workspace.sidebar.view",
  title: "harness.workspaces.files.sidebarView",
  component: "HarnessWorkspaceFilesTab",
  props: {
    icon: "folders",
    hostInputs: ["workspaceId", "workspacePath", "treeOnly", "treeTitle", "focusRequest"],
  },
})
export class FilesSidebarPanel {
  static readonly components = FilesPanel.components;
}
