import { GIT_WORKSPACE_UPDATES } from "../../shared/contracts.js";
import type { GitBranchService } from "../services/GitBranchService.js";
import { resolveWorkspaceRoot } from "../workspace-gate.js";

/**
 * @description The git state of a workspace as a source of updates
 * @summary An item is the workspace id. The workspace is checked before a page may listen; the
 * workspace is polled by {@link GitBranchService} while at least one page does. It has the shape
 * of the `UpdateSource` of `@decaf-ts/harness/shared`, which a plugin backend does not import.
 * @class GitWorkspaceSource
 * @category Plugins
 * @memberOf module:harness-git
 */
export class GitWorkspaceSource {
  readonly name = GIT_WORKSPACE_UPDATES;

  /**
   * @param {GitBranchService} branches - the service whose poll loop tells the changes.
   */
  constructor(private readonly branches: GitBranchService) {}

  /**
   * @param {string} id - the workspace id.
   * @returns {Promise<void>} resolves for a registered workspace.
   * @throws {GitNotFoundError} (404) for an unknown workspace.
   */
  async check(id: string): Promise<void> {
    await resolveWorkspaceRoot(id);
  }

  /**
   * @param {string} id - the workspace id.
   * @param {function(): void} changed - called when the branch, the commit or the worktrees changed.
   * @returns {Promise<function(): void>} closes the reader; the last one stops the poll.
   */
  async open(id: string, changed: () => void): Promise<() => void> {
    return this.branches.watchEvents(id, changed);
  }
}
