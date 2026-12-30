import { Service } from "@decaf-ts/core";
import {
  RECOVERY_UPDATES,
  SESSION_AUTO_RESUME_BUS_KEY,
  SESSION_AUTO_RESUME_EVENT_CHANNEL,
  type SessionAutoResumeView,
} from "../../contracts";
import { SessionAutoResumeNotFoundError } from "../../errors";

/** What the source reads of the event bus: an observable of values. */
interface ObservableLike<T> {
  subscribe(observer: {
    next: (value: T) => void;
    error: (error: unknown) => void;
    complete: () => void;
  }): { unsubscribe(): void };
}

/** The event bus surface the recovery source reads. */
interface ObservableBus {
  observable<C>(event: string): ObservableLike<C>;
}

/**
 * @description The recovery view as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` follows the plugin's recovery
 * event channel and calls `changed()` alone at each event, so the card reads the view again by
 * its route. The route `/session-auto-resume/stream` stays for programs outside. It has the shape
 * of the `UpdateSource` of `@decaf-ts/harness/shared`.
 * @class RecoverySource
 * @category Plugins
 * @memberOf module:harness-session-auto-resume
 */
export class RecoverySource {
  readonly name = RECOVERY_UPDATES;

  /**
   * @param {string} id - the item; only `all`.
   * @returns {Promise<void>} resolves for `all`.
   * @throws {SessionAutoResumeNotFoundError} 404 for any other item.
   */
  async check(id: string): Promise<void> {
    if (id !== "all") {
      throw new SessionAutoResumeNotFoundError(
        `There is no recovery item "${id}"`
      );
    }
  }

  /**
   * @param {string} id - the item; `all`.
   * @param {function(unknown=): Promise<void>} changed - called with no piece at each event of
   * the recovery channel.
   * @returns {Promise<function(): void>} ends the subscription.
   */
  async open(
    _id: string,
    changed: (data?: unknown) => Promise<void>
  ): Promise<() => void> {
    const bus = Service.get(SESSION_AUTO_RESUME_BUS_KEY) as unknown as ObservableBus;
    const subscription = bus
      .observable<SessionAutoResumeView>(SESSION_AUTO_RESUME_EVENT_CHANNEL)
      .subscribe({
        next: () => void changed(),
        error: () => undefined,
        complete: () => undefined,
      });
    return () => subscription.unsubscribe();
  }
}
