import { RemoteError } from "../../shared/errors.js";

/** Event channel published whenever remote control state, devices or requests change. */
export const REMOTE_CHANGE_CHANNEL = "remote/changed";

/** Name of the update source the owner page observes. */
export const REMOTE_UPDATES = "Remote";

/**
 * @description The remote control state as a source of updates
 * @summary One item, `all`: the owner page reloads `GET /remote/state` when a request
 * arrives, is admitted or denied, a device leaves, or the connection changes.
 * @class RemoteUpdateSource
 * @category Plugins
 */
export class RemoteUpdateSource {
  readonly name = REMOTE_UPDATES;

  constructor(private readonly bus: { observable(name: string): { subscribe(next: () => void): { unsubscribe(): void } } }) {}

  async check(id: string): Promise<void> {
    if (id !== "all") {
      throw new RemoteError(`There is no remote item "${id}"`, "RemoteNotFoundError", 404);
    }
  }

  async open(
    _id: string,
    changed: () => Promise<void>
  ): Promise<() => void> {
    const subscription = this.bus.observable(REMOTE_CHANGE_CHANNEL).subscribe(() => {
      void changed();
    });
    return () => subscription.unsubscribe();
  }
}
