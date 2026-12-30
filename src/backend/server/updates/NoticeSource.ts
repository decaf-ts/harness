import { HarnessError } from "../../../shared/errors";
import { NOTICE_UPDATES } from "../../../shared/notices";
import type { SseBridgeService } from "../events/sse";

/**
 * @description The short notices of the application as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` subscribes to the notice
 * stream of the SSE bridge and hands each notice to the pages as a piece. It has the shape of
 * the `UpdateSource` of `@decaf-ts/harness/shared`.
 * @class NoticeSource
 * @category Server
 */
export class NoticeSource {
  readonly name = NOTICE_UPDATES;

  /**
   * @param {SseBridgeService} bridge - the service that produces the notices.
   */
  constructor(private readonly bridge: SseBridgeService) {}

  /**
   * @param {string} id - the item; only `all`.
   * @returns {Promise<void>} resolves for `all`.
   * @throws {HarnessError} 404 for any other item.
   */
  async check(id: string): Promise<void> {
    if (id !== "all") {
      throw new HarnessError(`There are no notices of "${id}"`, "NoticeNotFoundError", 404);
    }
  }

  /**
   * @param {string} id - the item; `all`.
   * @param {function(unknown=): Promise<void>} changed - called with each notice.
   * @returns {Promise<function(): void>} ends the subscription.
   */
  async open(id: string, changed: (data?: unknown) => Promise<void>): Promise<() => void> {
    const subscription = this.bridge.noticeStream().subscribe({
      next: (notice) => void changed(notice),
      error: () => undefined,
    });
    return () => subscription.unsubscribe();
  }
}
