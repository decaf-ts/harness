/**
 * @module harness-files/ui/services/tabs
 * @description One right panel tab per workspace file.
 * @summary Answers `WORKSPACE_FILES_TABS` with the `files.panel` entry, keyed by path. Opening a
 * file beside the tree asks the shell for at least 640 px of docked panel (`minWidth`) so the
 * side panel can open beside it; under 560 px the panel keeps the file as a tab.
 */
import {
  mayLeaveRightPanelWorkspace,
  requestRightPanelEntry,
  updateRightPanelTabs,
  type RightPanelInstance,
} from "@decaf-ts/harness-side-panel/ui/shell";
import { moveFileText } from "../helpers/buffers";
import { fileIconName, fileIconTone } from "../helpers/tree";
import { FILES_PANEL_ID } from "../panels";
import type { WorkspaceFilesTabs, WorkspaceFilesTarget } from "../transport/tabs";

let sequence = Date.now();

/** Least width in pixels the right panel needs so a file opens beside the tree. */
const SIDE_MIN_PANEL_WIDTH = 640;

/**
 * Tab of one file: titled with its name, its path on hover, and drawn with the icon of its type.
 * @param {string} path - workspace-relative path, also the tab key.
 * @returns {RightPanelInstance} the instance of the files panel.
 */
export function fileTab(path: string): RightPanelInstance {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const entry = { name, path, type: "file" } as const;
  return { key: path, title: name, tooltip: path, icon: fileIconName(entry), iconClass: fileIconTone(entry) };
}

/** Opens each file in its own tab of the right panel. */
export const FILES_TABS: WorkspaceFilesTabs = {
  moved(from: string, to: string | null, workspace: WorkspaceFilesTarget): void {
    // Unsaved text follows its file, also when no tab of it is open.
    const root = `${workspace.root || workspace.workspaceId}::`;
    moveFileText(root + from, to === null ? null : root + to);
    updateRightPanelTabs({
      id: FILES_PANEL_ID,
      workspaceId: workspace.workspaceId,
      map: (key) => {
        if (key !== from && !key.startsWith(`${from}/`)) return undefined;
        if (to === null) return null;
        const path = to + key.slice(from.length);
        sequence += 1;
        return {
          instance: fileTab(path),
          data: { openRequest: { path, renamedFrom: key, token: sequence } },
        };
      },
    });
  },
  mayRemove(path: string, workspaceId: string): Promise<boolean> {
    return mayLeaveRightPanelWorkspace(
      (entryId, key) => entryId === FILES_PANEL_ID && (key === path || !!key?.startsWith(`${path}/`)),
      workspaceId
    );
  },
  openFile(path: string, side?: boolean): void {
    sequence += 1;
    requestRightPanelEntry(
      FILES_PANEL_ID,
      { openRequest: { path, token: sequence } },
      {
        ...fileTab(path),
        side: side ? "right" : undefined,
        ...(side ? { minWidth: SIDE_MIN_PANEL_WIDTH } : {}),
      }
    );
  },
};
