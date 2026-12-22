/**
 * @module harness-files/ui/transport/workspace-files-chat
 * @description Optional host seam for inserting a workspace path into chat.
 * @summary The files tab never knows the chat component or composer. A host
 * that mounts it may provide `WORKSPACE_FILES_CHAT`; the `Add to chat` menu
 * item is shown only while a provider exists and calls `addReference` once
 * with the workspace-relative path (approved door 6, AC 20).
 */
import { InjectionToken } from "@angular/core";

/**
 * Receiver that inserts one workspace path reference into the host chat
 * @summary `addReference` receives the workspace-relative path, without the
 * `@` prefix or trailing space; the host owns the exact draft insertion.
 * @interface WorkspaceFilesChat
 * @memberOf module:harness-files/ui/transport/workspace-files-chat
 */
export interface WorkspaceFilesChat {
  /**
   * Insert one workspace-relative path reference into the chat draft.
   * @param {string} path - workspace-relative path.
   * @returns {void}
   */
  addReference(path: string): void;
}

/**
 * @description Optional host receiver of references added from the files menu
 * @summary No default provider: when absent the `Add to chat` item is omitted.
 * @const WORKSPACE_FILES_CHAT
 * @type {InjectionToken<WorkspaceFilesChat>}
 * @memberOf module:harness-files/ui/transport/workspace-files-chat
 */
export const WORKSPACE_FILES_CHAT = new InjectionToken<WorkspaceFilesChat>(
  "WORKSPACE_FILES_CHAT"
);
