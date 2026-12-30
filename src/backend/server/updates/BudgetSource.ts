import { HarnessError } from "../../../shared/errors";
import { BUDGET_UPDATES } from "../../../shared/updates";
import type { EventBus } from "../../core/events/EventBus";
import {
  BUDGET_ALERT_CHANNEL,
  BUDGET_CHANGED_CHANNEL,
} from "../services/BudgetService";

/**
 * @description The budgets as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` listens to
 * `budget/changed` and `budget/alert` and sends one `changed()` per tick; the
 * page reads the budgets again by `GET /ai/budgets`. It has the shape of the
 * `UpdateSource` of `@decaf-ts/harness/shared` and carries no notices.
 * @class BudgetSource
 * @category Server
 */
export class BudgetSource {
  readonly name = BUDGET_UPDATES;

  /**
   * @param {Pick<EventBus, "register">} bus - the event bus where the budget channels are dispatched.
   */
  constructor(private readonly bus: Pick<EventBus, "register">) {}

  /**
   * @param {string} id - the item; only `all`.
   * @returns {Promise<void>} resolves for `all`.
   * @throws {HarnessError} 404 for any other item.
   */
  async check(id: string): Promise<void> {
    if (id !== "all") {
      throw new HarnessError("Unknown budget item", "UpdateSourceError", 404);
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
    const stopChanged = this.bus.register(
      BUDGET_CHANGED_CHANNEL,
      "emit",
      announce
    );
    const stopAlert = this.bus.register(
      BUDGET_ALERT_CHANNEL,
      "emit",
      announce
    );
    return () => {
      stopChanged();
      stopAlert();
      if (pending) {
        clearImmediate(pending);
        pending = null;
      }
    };
  }
}
