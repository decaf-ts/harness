import "reflect-metadata";
import {
  ObserverSubscriptionRegistry,
  type ConnectionClaim,
  type ObserverSubscriptionRecord,
} from "@decaf-ts/for-nest";
import type { UpdateSourceService } from "../../core/updates/UpdateSourceService";

/**
 * @description decaf's registry of who asked for what, plus one rule
 * @summary A connected page starts its items, a gone page ends them. A page that asked and never
 * connected starts nothing. A new connection that takes over one the server did not see drop is
 * told each item again, as if just followed. The topics come already accepted by
 * `UpdateSourceService.accept`.
 * @class UpdateSubscriptions
 * @extends ObserverSubscriptionRegistry
 * @category Server
 */
export class UpdateSubscriptions extends ObserverSubscriptionRegistry {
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

  override claimConnection(page: string, evict?: () => void): ConnectionClaim | undefined {
    const takeover = this.hasConnection(page);
    const claim = super.claimConnection(page, evict);
    if (!claim) return claim;
    // decaf adds its observer just after this call: the items start once it is there.
    queueMicrotask(() => {
      if (claim.isCurrent()) this.sources.follow(page, this.topicsFor(page), takeover);
    });
    return {
      ...claim,
      release: () => {
        const released = claim.release();
        if (released) this.sources.leave(page);
        return released;
      },
    };
  }
}
