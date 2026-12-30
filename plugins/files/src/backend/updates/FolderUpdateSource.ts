import type { MaybeContextualArg } from "@decaf-ts/core";
import { FilesValidationError } from "../../shared/errors";
import {
  WORKSPACE_FOLDER_UPDATES,
  parseWorkspaceFolderId,
} from "../../shared/workspace-files";
import {
  normalizeWatchDirs,
  validateWatchDirs,
  type FileWatchService,
} from "../services/FileWatchService";

/**
 * @description The folder of a workspace as a source of updates
 * @summary An item is `workspaceFolderId(workspaceId, dir)`. The workspace and the folder are
 * checked before a page may listen; the folder is watched by {@link FileWatchService} while at
 * least one page does. It has the shape of the `UpdateSource` of `@decaf-ts/harness/shared`, which
 * a plugin backend does not import.
 * @class FolderUpdateSource
 * @category Plugins
 * @memberOf module:harness-files
 */
export class FolderUpdateSource {
  readonly name = WORKSPACE_FOLDER_UPDATES;
  private readonly args: MaybeContextualArg<any>;

  /**
   * @param {FileWatchService} watch - the folder watcher.
   * @param {...MaybeContextualArg} args - decaf context given to the watcher.
   */
  constructor(
    private readonly watch: FileWatchService,
    ...args: MaybeContextualArg<any>
  ) {
    this.args = args;
  }

  /**
   * @param {string} id - the item.
   * @returns {Promise<void>} resolves for a folder of a registered workspace.
   * @throws {FilesValidationError} (400) for another text or an invalid folder.
   * @throws {WorkspaceError} (404) for an unknown workspace.
   * @throws {FilesForbiddenError} (403) when the folder escapes the workspace.
   */
  async check(id: string): Promise<void> {
    const { workspaceId, dirs } = this.read(id);
    await validateWatchDirs(workspaceId, dirs);
  }

  /**
   * @param {string} id - the item.
   * @param {function(): void} changed - called when the folder changed.
   * @returns {Promise<function(): void>} closes the watch.
   * @throws {FilesStreamLimitError} (429) when the workspace holds too many watched folders.
   */
  async open(id: string, changed: () => void): Promise<() => void> {
    const { workspaceId, dirs } = this.read(id);
    const stream = await this.watch.openChanges(workspaceId, dirs, ...this.args);
    stream.onDirsChanged(() => changed());
    return () => stream.close();
  }

  private read(id: string): { workspaceId: string; dirs: string[] } {
    const folder = parseWorkspaceFolderId(id);
    if (!folder) throw new FilesValidationError("Not a folder of a workspace");
    return { workspaceId: folder.workspaceId, dirs: normalizeWatchDirs(folder.dir) };
  }
}
