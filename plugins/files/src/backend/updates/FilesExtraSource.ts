import { FilesNotFoundError } from "../../shared/errors";
import { FILES_EXTRA_UPDATES } from "../../shared/extras";
import type { FilesExtrasService } from "../services/FilesExtrasService";

/**
 * @description The install job of the optional files extras as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` subscribes to the job of
 * {@link FilesExtrasService} and sends each change to the pages as a piece. The present state that
 * `subscribe` gives at once does not count: the page reads the job by its route. It has the shape
 * of the `UpdateSource` of `@decaf-ts/harness/shared`, which a plugin backend does not import.
 * @class FilesExtraSource
 * @category Plugins
 * @memberOf module:harness-files
 */
export class FilesExtraSource {
  readonly name = FILES_EXTRA_UPDATES;

  /**
   * @param {FilesExtrasService} extras - the service whose install job is followed.
   */
  constructor(private readonly extras: FilesExtrasService) {}

  /**
   * @param {string} id - the item; only `all`.
   * @returns {Promise<void>} resolves for `all`.
   * @throws {FilesNotFoundError} 404 for any other item.
   */
  async check(id: string): Promise<void> {
    if (id !== "all") {
      throw new FilesNotFoundError(`There is no extras job item "${id}"`);
    }
  }

  /**
   * @param {string} id - the item; `all`.
   * @param {function(unknown=): Promise<void>} changed - called with each job change.
   * @returns {Promise<function(): void>} ends the subscription.
   */
  async open(id: string, changed: (data?: unknown) => Promise<void>): Promise<() => void> {
    let present = true;
    return this.extras.subscribe((job) => {
      // `subscribe` tells the present state at once, before the page listens: it does not count.
      if (present) {
        present = false;
        return;
      }
      void changed(job);
    });
  }
}
