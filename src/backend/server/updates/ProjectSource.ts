import { HarnessError } from "../../../shared/errors";
import { PROJECT_UPDATES } from "../../../shared/updates";
import type { ProjectService } from "../../core/project/ProjectService";

/**
 * @description The projects list as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` listens to the project service and
 * sends one `changed()` per tick when a project was created, updated, paused, resumed, archived,
 * restored or had folders changed. It has the shape of the `UpdateSource` of
 * `@decaf-ts/harness/shared` and carries no notices.
 * @class ProjectSource
 * @category Server
 */
export class ProjectSource {
  readonly name = PROJECT_UPDATES;

  /**
   * @param {Pick<ProjectService, "onChange">} projects - the project service that announces its writes.
   */
  constructor(private readonly projects: Pick<ProjectService, "onChange">) {}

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
    const stop = this.projects.onChange(announce);
    return () => {
      stop();
      if (pending) {
        clearImmediate(pending);
        pending = null;
      }
    };
  }
}
