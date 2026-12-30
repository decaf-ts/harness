import { HarnessError } from "../../../shared/errors";
import { WORKFLOWS_UPDATES } from "../../../shared/updates";
import type { EventBus } from "../../core/events/EventBus";
import {
  WORKFLOW_RUN_CHANNEL,
  WORKFLOW_RUN_END_EVENT,
  WORKFLOW_RUN_START_EVENT,
} from "../../core/workflow/events";
import type { WorkflowTriggerService } from "../../core/workflow/WorkflowTriggerService";

/**
 * @description The workflow triggers as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` listens to
 * the trigger service and to the `workflow/run` channel, and sends one
 * `changed()` per tick when a trigger changed, or when a run started or ended.
 * It has the shape of the `UpdateSource` of `@decaf-ts/harness/shared`.
 * @class WorkflowsSource
 * @category Server
 */
export class WorkflowsSource {
  readonly name = WORKFLOWS_UPDATES;

  /**
   * @param {Pick<WorkflowTriggerService, "onChange">} triggers - the trigger owner that announces its changes.
   * @param {Pick<EventBus, "observable">} bus - the event bus whose run channel tells the start and the end of every run.
   */
  constructor(
    private readonly triggers: Pick<WorkflowTriggerService, "onChange">,
    private readonly bus: Pick<EventBus, "observable">
  ) {}

  /**
   * @param {string} id - the item; only `all`.
   * @returns {Promise<void>} resolves for `all`.
   * @throws {HarnessError} 404 for any other item.
   */
  async check(id: string): Promise<void> {
    if (id !== "all") {
      throw new HarnessError("Unknown workflows item", "UpdateSourceError", 404);
    }
  }

  /**
   * @param {string} id - the item; `all`.
   * @param {function(unknown=): Promise<void>} changed - called once per tick that has a change.
   * @returns {Promise<function(): void>} ends the subscriptions and any change still pending.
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
    const stop = this.triggers.onChange(announce);
    const runs = this.bus
      .observable<Record<string, unknown>>(WORKFLOW_RUN_CHANNEL)
      .subscribe({
        next: (frame) => {
          const type = frame?.type;
          if (
            type === WORKFLOW_RUN_START_EVENT ||
            type === WORKFLOW_RUN_END_EVENT
          ) {
            announce();
          }
        },
        error: () => undefined,
      });
    return () => {
      stop();
      runs.unsubscribe();
      if (pending) {
        clearImmediate(pending);
        pending = null;
      }
    };
  }
}
