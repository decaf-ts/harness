import { HarnessError } from "../../../shared/errors";
import { WORKSPACE_CHECKS_UPDATES } from "../../../shared/updates";
import type { TaskChecksService } from "../../core/task/checks/TaskChecksService";
import type { WorkspaceRegistry } from "../../core/workspace/WorkspaceRegistry";

/**
 * @description The checks of a workspace as a source of updates
 * @summary An item is the workspace id. `check` refuses with `404` a workspace
 * that the registry does not have. `open` listens to the changes of the checks
 * for that workspace and for its owner workspace, and sends one `changed()` per
 * tick. It has the shape of the `UpdateSource` of `@decaf-ts/harness/shared`.
 * @class WorkspaceChecksSource
 * @category Server
 */
export class WorkspaceChecksSource {
  readonly name = WORKSPACE_CHECKS_UPDATES;

  /**
   * @param {Pick<TaskChecksService, "onChange" | "ownerOf">} checks - the checks service that announces its changes.
   * @param {Pick<WorkspaceRegistry, "get">} workspaces - the registry of workspaces.
   */
  constructor(
    private readonly checks: Pick<TaskChecksService, "onChange" | "ownerOf">,
    private readonly workspaces: Pick<WorkspaceRegistry, "get">
  ) {}

  /**
   * @param {string} id - the workspace id.
   * @returns {Promise<void>} resolves for a registered workspace.
   * @throws {HarnessError} 404 for an unknown workspace.
   */
  async check(id: string): Promise<void> {
    const workspace = await this.workspaces.get(id);
    if (!workspace) {
      throw new HarnessError("Unknown workspace", "UpdateSourceError", 404);
    }
  }

  /**
   * @param {string} id - the workspace id.
   * @param {function(unknown=): Promise<void>} changed - called once per tick that has a change.
   * @returns {Promise<function(): void>} ends the subscription and any change still pending.
   */
  async open(
    id: string,
    changed: (data?: unknown) => Promise<void>
  ): Promise<() => void> {
    let owner: string | undefined;
    try {
      owner = await this.checks.ownerOf(id);
    } catch {
      owner = undefined;
    }
    let pending: ReturnType<typeof setImmediate> | null = null;
    const announce = (workspaceId: string): void => {
      if (workspaceId !== id && workspaceId !== owner) return;
      if (pending) return;
      pending = setImmediate(() => {
        pending = null;
        void changed();
      });
    };
    const stop = this.checks.onChange(announce);
    return () => {
      stop();
      if (pending) {
        clearImmediate(pending);
        pending = null;
      }
    };
  }
}
