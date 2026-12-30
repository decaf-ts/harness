import { HarnessError } from "../../../shared/errors";
import { BOARD_UPDATES } from "../../../shared/updates";
import type { BoardColumnService } from "../../core/board/BoardColumnService";
import type { TaskService } from "../../core/task/TaskService";
import type { SseBridgeService } from "../events/sse";

/**
 * @description The task board as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` listens to the task service and
 * the column service and sends one `changed()` per tick when something was created, updated,
 * routed, transitioned or given dependencies, or when the columns change. It has the shape of
 * the `UpdateSource` of `@decaf-ts/harness/shared`.
 * @class BoardSource
 * @category Server
 */
export class BoardSource {
  readonly name = BOARD_UPDATES;

  /**
   * @param {Pick<TaskService, "onChange">} tasks - the task service that announces its writes.
   * @param {SseBridgeService} bridge - the service whose notices say what a conversation does now.
   * @param {Pick<BoardColumnService, "onChange">} columns - the column service that announces its changes.
   */
  constructor(
    private readonly tasks: Pick<TaskService, "onChange">,
    private readonly bridge: SseBridgeService,
    private readonly columns: Pick<BoardColumnService, "onChange">
  ) {}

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
    const announce = (): void => {
      if (pending) return;
      pending = setImmediate(() => {
        pending = null;
        void changed();
      });
    };
    const stop = this.tasks.onChange(announce);
    const stopColumns = this.columns.onChange(announce);
    const notices = this.bridge.noticeStream().subscribe({
      next: (notice) => {
        if (notice.type === "session-live") announce();
      },
      error: () => undefined,
    });
    return () => {
      stop();
      stopColumns();
      notices.unsubscribe();
      if (pending) {
        clearImmediate(pending);
        pending = null;
      }
    };
  }
}
