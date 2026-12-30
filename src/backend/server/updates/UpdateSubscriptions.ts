import "reflect-metadata";
import {
  ObserverSubscriptionRegistry,
  type ConnectionClaim,
  type ObserverSubscriptionRecord,
} from "@decaf-ts/for-nest";
import type { RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { currentRemoteVisitor } from "../../core/context/device-origin";
import type { UpdateSourceService } from "../../core/updates/UpdateSourceService";
import { deviceMayObserveTopic } from "../../../shared/remote/device-routes";

/**
 * @description decaf's registry of who asked for what, plus one rule
 * @summary A connected page starts its items, a gone page ends them. A page that asked and never
 * connected starts nothing. A new connection that takes over one the server did not see drop is
 * told each item again, as if just followed. The topics come already accepted by
 * `UpdateSourceService.accept`. Both carriers ask {@link UpdateSubscriptions.matches} before each
 * piece, so what a device may follow is judged there, with the access it has at that moment.
 * @class UpdateSubscriptions
 * @extends ObserverSubscriptionRegistry
 * @category Server
 */
export class UpdateSubscriptions extends ObserverSubscriptionRegistry {
  /** The device that reads the connection of each page; a page of this computer has none. */
  private readonly readers = new Map<string, RemoteVisitor>();

  constructor(private readonly sources: UpdateSourceService) {
    super();
  }

  /**
   * @description Keeps the list of a page
   * @summary decaf drops a topic over 512 characters; a path may be longer, so the accepted list is
   * kept whole.
   * @param {string} page - the page.
   * @param {string[]} [topics] - its accepted topics.
   * @return {Object} decaf's record.
   */
  override upsert(page: string, topics: string[] = []): ObserverSubscriptionRecord {
    const record = super.upsert(page, []);
    record.topics = [...topics];
    if (this.hasConnection(page)) this.sources.follow(page, record.topics);
    return record;
  }

  override remove(page: string): boolean {
    const removed = super.remove(page);
    this.sources.leave(page);
    return removed;
  }

  /**
   * @description Whether one update goes to a page now
   * @param {string} page - the page.
   * @param {string} topic - topic of the update.
   * @return {boolean} true when the page follows it and its device, if any, may follow it now.
   */
  override matches(page: string, topic: string): boolean {
    return super.matches(page, topic) && deviceMayObserveTopic(this.readers.get(page), topic);
  }

  /**
   * @description Takes the connection of a page
   * @param {string} page - the page.
   * @param {function(): void} [evict] - ends this connection when a newer one takes over.
   * @param {RemoteVisitor} [reader] - the device that reads it; the one of the request when not given.
   * @return {Object | undefined} decaf's claim, or nothing for an empty page.
   */
  override claimConnection(
    page: string,
    evict?: () => void,
    reader = currentRemoteVisitor() as RemoteVisitor | undefined
  ): ConnectionClaim | undefined {
    const takeover = this.hasConnection(page);
    const claim = super.claimConnection(page, evict);
    if (!claim) return claim;
    if (reader) this.readers.set(page, reader);
    else this.readers.delete(page);
    // decaf adds its observer just after this call: the items start once it is there.
    queueMicrotask(() => {
      if (claim.isCurrent()) this.sources.follow(page, this.topicsFor(page), takeover);
    });
    return {
      ...claim,
      release: () => {
        const released = claim.release();
        if (released) {
          this.readers.delete(page);
          this.sources.leave(page);
        }
        return released;
      },
    };
  }
}
