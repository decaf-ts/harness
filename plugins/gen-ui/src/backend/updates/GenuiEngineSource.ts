import { GenuiNotFoundError } from "../../shared/errors";
import { GENUI_ENGINE_UPDATES } from "../../shared/engines";
import type { GenuiEngineService } from "../services/GenuiEngineService";

/**
 * @description The install job of the rendering engines as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` subscribes to the job of
 * {@link GenuiEngineService} and sends each change to the pages as a piece. The present state that
 * `subscribe` gives at once does not count: the page reads the job by its route. It has the shape
 * of the `UpdateSource` of `@decaf-ts/harness/shared`, which a plugin backend does not import.
 * @class GenuiEngineSource
 * @category Plugins
 * @memberOf module:harness-genui
 */
export class GenuiEngineSource {
  readonly name = GENUI_ENGINE_UPDATES;

  /**
   * @param {GenuiEngineService} engines - the service whose install job is followed.
   */
  constructor(private readonly engines: GenuiEngineService) {}

  /**
   * @param {string} id - the item; only `all`.
   * @returns {Promise<void>} resolves for `all`.
   * @throws {GenuiNotFoundError} 404 for any other item.
   */
  async check(id: string): Promise<void> {
    if (id !== "all") {
      throw new GenuiNotFoundError(`There is no engines job item "${id}"`);
    }
  }

  /**
   * @param {string} id - the item; `all`.
   * @param {function(unknown=): Promise<void>} changed - called with each job change.
   * @returns {Promise<function(): void>} ends the subscription.
   */
  async open(id: string, changed: (data?: unknown) => Promise<void>): Promise<() => void> {
    let present = true;
    return this.engines.subscribe((job) => {
      // `subscribe` tells the present state at once, before the page listens: it does not count.
      if (present) {
        present = false;
        return;
      }
      void changed(job);
    });
  }
}
