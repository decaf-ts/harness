/**
 * @module harness-files/ui/transport/workspace-files-tabs
 * @description Host seam that shows one file in its own tab.
 * @summary With a host that has tabs a
 * file opens in a tab of its own; without this token it opens in place.
 */
import { InjectionToken } from "@angular/core";

/** The workspace an action was done in, which may no longer be the one on screen when it ends. */
export interface WorkspaceFilesTarget {
  readonly workspaceId: string;
  /** Root folder of that workspace. */
  readonly root: string;
}

/**
 * Host that opens workspace files in tabs.
 * @interface WorkspaceFilesTabs
 */
export interface WorkspaceFilesTabs {
  /**
   * Opens or activates the tab of one file.
   * @param {string} path - workspace-relative path.
   * @param {boolean} [side] - open it in a pane beside (the "Open to the side" action).
   * @returns {void}
   */
  openFile(path: string, side?: boolean): void;

  /**
   * Tells the tabs of a renamed or deleted entry, and of everything below it.
   * @param {string} from - old workspace-relative path.
   * @param {string | null} to - new path, or `null` when it was deleted.
   * @param {WorkspaceFilesTarget} workspace - where it happened: only its tabs and text change.
   * @returns {void}
   */
  moved?(from: string, to: string | null, workspace: WorkspaceFilesTarget): void;

  /**
   * Asks every tab of an entry, or of what is below it, before it is deleted.
   * @param {string} path - workspace-relative path.
   * @param {string} workspaceId - workspace of the entry.
   * @returns {Promise<boolean>} `false` when unsaved text must stay.
   */
  mayRemove?(path: string, workspaceId: string): Promise<boolean>;
}

/** Optional host that opens files in tabs. */
export const WORKSPACE_FILES_TABS = new InjectionToken<WorkspaceFilesTabs>(
  "WORKSPACE_FILES_TABS"
);
