import { HarnessError } from "../../../shared/errors";
import { BOARD_UPDATES } from "../../../shared/updates";
import type { TaskService } from "../../core/task/TaskService";

/**
 * @description The task board as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` listens to the task service and
 * sends one `changed()` per tick when something was created, updated, routed, transitioned or
 * given dependencies. It has the shape of the `UpdateSource` of `@decaf-ts/harness/shared`.
 * @class BoardSource
 * @category Server
 */
export class BoardSource {
  readonly name = BOARD_UPDATES;

  /**
   * @param {Pick<TaskService, "onChange">} tasks - the task service that announces its writes.
   */
  constructor(private readonly tasks: Pick<TaskService, "onChange">) {}

  /**
   * @param {string} id - the item; only `all`.
   * @returns {Promise<void>} resolves for `all`.
   * @throws {HarnessError} 404 for any other item.
   */
  async check(id: string): Promise<void> {
    if (id !== "all") {
      throw new HarnessError("Unknown board item", "UpdateSourceError", 404);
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
    const stop = this.tasks.onChange(() => {
      if (pending) return;
      pending = setImmediate(() => {
        pending = null;
        void changed();
      });
    });
    return () => {
      stop();
      if (pending) {
        clearImmediate(pending);
        pending = null;
      }
    };
  }
}
