import { HarnessError } from "../../../shared/errors";
import { PROJECT_UPDATES } from "../../../shared/updates";
import type { ProjectService } from "../../core/project/ProjectService";
import type { TaskChecksService } from "../../core/task/checks/TaskChecksService";

/**
 * @description The projects list as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` listens to the project service and
 * to the checks service of the task engine and sends one `changed()` per tick when a project was
 * created, updated, paused, resumed, archived, restored or had folders changed, or when a check of
 * a folder ended and changes the health of a project. It has the shape of the `UpdateSource` of
 * `@decaf-ts/harness/shared` and carries no notices.
 * @class ProjectSource
 * @category Server
 */
export class ProjectSource {
  readonly name = PROJECT_UPDATES;

  /**
   * @param {Pick<ProjectService, "onChange">} projects - the project service that announces its writes.
   * @param {Pick<TaskChecksService, "onChange">} checks - the checks service that announces the end of a check.
   */
  constructor(
    private readonly projects: Pick<ProjectService, "onChange">,
    private readonly checks: Pick<TaskChecksService, "onChange">
  ) {}

  /**
   * @param {string} id - the item; only `all`.
   * @returns {Promise<void>} resolves for `all`.
   * @throws {HarnessError} 404 for any other item.
   */
  async check(id: string): Promise<void> {
    if (id !== "all") {
      throw new HarnessError("Unknown project item", "UpdateSourceError", 404);
    }
  }

  /**
   * @param {string} id - the item; `all`.
   * @param {function(unknown=): Promise<void>} changed - called once per tick that has a change.
   * @returns {Promise<function(): void>} ends the subscription and any change still pending.
   */
  async open(
    _id: string,
    changed: (data?: unknown) => Promise<void>
  ): Promise<() => void> {
    let pending: ReturnType<typeof setImmediate> | null = null;
    const announce = (): void => {
      if (pending) return;
      pending = setImmediate(() => {
        pending = null;
        void changed();
      });
    };
    const stopProjects = this.projects.onChange(announce);
    const stopChecks = this.checks.onChange(announce);
    return () => {
      stopProjects();
      stopChecks();
      if (pending) {
        clearImmediate(pending);
        pending = null;
      }
    };
  }
}
