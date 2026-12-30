import "reflect-metadata";
import { Adapter, Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { HarnessError, describeError } from "../../../shared/errors";
import {
  UPDATE_EVENT,
  decodeUpdateId,
  parseUpdateTopic,
  type UpdateSource,
  type UpdateSourceRegistry,
} from "../../../shared/updates";
import { withHarnessContext } from "../context";

/** Alias of the adapter that publishes the updates; it stores nothing. */
export const UPDATES_ALIAS = "harness-updates";

/** One item that somebody listens to, opened once for all the pages. */
interface Followed {
  readonly source: UpdateSource;
  /** Encoded id, as the pages wrote it in their topics. */
  readonly id: string;
  readonly pages: Set<string>;
  /** Whether the source opened it. */
  ready: Promise<boolean>;
  close?: () => void;
  gone: boolean;
}

/**
 * @description Sources of updates, who follows what, and publishing
 * @summary Registered as `harness-update-sources`. A plugin adds its source while it is on. An item
 * is opened when the first page follows it and closed when the last one leaves. An update is
 * published through an adapter of its own, so it reaches decaf's observers without any stored
 * record. Each item is also published to a page once, as soon as it is watched: that is how a page
 * recovers what changed while it was away.
 * @class UpdateSourceService
 * @extends Service
 * @category Core
 */
@service("harness-update-sources")
export class UpdateSourceService extends Service implements UpdateSourceRegistry {
  private readonly sources = new Map<string, UpdateSource>();
  /** Names this process has registered; a page asking one whose source is temporarily gone stays known. */
  private readonly known = new Set<string>();
  private readonly items = new Map<string, Followed>();
  /** Keys of the items of each page. */
  private readonly pages = new Map<string, Set<string>>();
  private publisher?: Adapter<any, any, any, any>;

  constructor() {
    super();
  }

  /**
   * @description The adapter the updates are published on, created on the first call
   * @summary Call it after the persistence of the server booted: a RAM adapter also takes the
   * flavour name `ram`.
   * @return {Adapter} the adapter.
   */
  adapter(): Adapter<any, any, any, any> {
    this.publisher ??= new RamAdapter({ user: "harness" }, UPDATES_ALIAS);
    return this.publisher;
  }

  /**
   * @description Offers a source
   * @param {UpdateSource} source - the source; its name belongs to one source at a time.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} takes it back, tells its pages and ends every item of it.
   * @throws {HarnessError} 409 when the name is taken.
   */
  register(source: UpdateSource, ...args: MaybeContextualArg<any>): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.register);
    if (this.sources.has(source.name)) {
      throw new HarnessError(`The update source "${source.name}" already exists`, "UpdateSourceError", 409);
    }
    this.sources.set(source.name, source);
    this.known.add(source.name);
    // A source that comes back opens each item its pages still ask for, and tells them once.
    const asked = new Map<string, string[]>();
    for (const [page, keys] of [...this.pages]) {
      for (const key of [...keys]) {
        if (!key.startsWith(`${source.name}.`)) continue;
        asked.set(key, [...(asked.get(key) ?? []), page]);
      }
    }
    for (const [key, pages] of asked) {
      const item = this.items.get(key) ?? this.open(key, source, key.slice(source.name.length + 1));
      for (const page of pages) item.pages.add(page);
      void item.ready.then((ready) => {
        if (ready && pages.some((page) => item.pages.has(page))) this.publish(item);
      });
    }
    log.debug(`Update source "${source.name}" registered`);
    return () => {
      if (this.sources.get(source.name) !== source) return;
      this.sources.delete(source.name);
      for (const [key, item] of [...this.items]) {
        if (item.source !== source) continue;
        // Its pages are told that the item changed; they keep asking for it while the source is gone.
        void this.publish(item);
        this.end(key, item);
      }
    };
  }

  /**
   * @description The topics that may be followed
   * @param {Array} topics - topics as a page wrote them.
   * @return {Promise<string[]>} those with a source that accepts the item, in the same order.
   */
  async accept(topics: readonly unknown[]): Promise<string[]> {
    const accepted = await Promise.all(
      topics.map(async (topic) => {
        const item = parseUpdateTopic(topic);
        if (!item) return undefined;
        const source = this.sources.get(item.name);
        // A known source that is off keeps the topic asked, so it opens when the source returns.
        if (!source) return this.known.has(item.name) ? (topic as string) : undefined;
        try {
          await source.check(decodeUpdateId(item.id));
          return topic as string;
        } catch (error: unknown) {
          this.log.for(this.accept).debug(`Refused an item of "${item.name}": ${describeError(error)}`);
          return undefined;
        }
      })
    );
    return accepted.filter((topic): topic is string => topic !== undefined);
  }

  /**
   * @description Sets the whole list of items of a connected page
   * @summary New items start before the old ones end. Topics must come from {@link accept}. An item
   * that failed to open is opened again when the page sends it again.
   * @param {string} page - the page.
   * @param {string[]} topics - its topics; an empty list makes the page leave.
   * @param {boolean} [again] - also says each item the page already follows, for a page that came
   * back on a new connection; its watches stay.
   * @return {void}
   */
  follow(page: string, topics: readonly string[], again = false): void {
    const before = this.pages.get(page) ?? new Set<string>();
    const after = new Set<string>();
    for (const topic of topics) {
      const parsed = parseUpdateTopic(topic);
      if (!parsed) continue;
      const key = `${parsed.name}.${parsed.id}`;
      if (after.has(key)) continue;
      const source = this.sources.get(parsed.name);
      if (!source) {
        // A known source that is off stays asked, so it opens its items when it returns.
        if (this.known.has(parsed.name)) after.add(key);
        continue;
      }
      after.add(key);
      if (before.has(key) && !again && this.items.has(key)) continue;
      this.watch(page, key, source, parsed.id);
    }
    for (const key of before) {
      const item = this.items.get(key);
      if (after.has(key) || !item) continue;
      item.pages.delete(page);
      if (!item.pages.size) this.end(key, item);
    }
    if (after.size) this.pages.set(page, after);
    else this.pages.delete(page);
  }

  /**
   * @description The items of a source that a connected page follows now
   * @param {string} name - name of the source.
   * @return {string[]} the items.
   */
  followed(name: string): string[] {
    return [...this.items.values()]
      .filter(({ source, pages }) => source.name === name && pages.size > 0)
      .map(({ id }) => decodeUpdateId(id));
  }

  /**
   * @description Ends what a page that is gone followed
   * @param {string} page - the page.
   * @return {void}
   */
  leave(page: string): void {
    this.follow(page, []);
  }

  /**
   * @description Ends every item and lets go of the adapter, when the server closes
   * @return {void}
   */
  stop(): void {
    for (const [key, item] of [...this.items]) this.end(key, item);
    this.pages.clear();
    if (this.publisher) Adapter.unregister(UPDATES_ALIAS);
    this.publisher = undefined;
  }

  /** Opens or joins one item for a page that asks it; a page is told once when it is ready. */
  private watch(page: string, key: string, source: UpdateSource, id?: string): void {
    const encoded = id ?? key.slice(source.name.length + 1);
    const item = this.items.get(key) ?? this.open(key, source, encoded);
    item.pages.add(page);
    void item.ready.then((ready) => {
      if (ready && item.pages.has(page)) this.publish(item);
    });
  }

  private open(key: string, source: UpdateSource, id: string): Followed {
    const item: Followed = { source, id, pages: new Set(), gone: false, ready: Promise.resolve(false) };
    this.items.set(key, item);
    item.ready = Promise.resolve()
      .then(() => source.open(decodeUpdateId(id), (piece?: unknown) => this.publish(item, piece)))
      .then((close) => {
        if (item.gone) {
          close();
          return false;
        }
        item.close = close;
        return true;
      })
      .catch((error: unknown) => {
        this.log.for(this.open).error(`Could not watch an item of "${source.name}": ${describeError(error)}`);
        if (this.items.get(key) === item) {
          this.items.delete(key);
          // Forgotten by the pages too, so the next list of a page opens it again.
          for (const page of item.pages) this.pages.get(page)?.delete(key);
        }
        return false;
      });
    return item;
  }

  private end(key: string, item: Followed): void {
    item.gone = true;
    this.items.delete(key);
    try {
      item.close?.();
    } catch (error: unknown) {
      this.log.for(this.end).error(`Could not stop an item of "${item.source.name}": ${describeError(error)}`);
    }
  }

  /**
   * Publishes one update, with or without a piece.
   * @param {Followed} item - the item that changed.
   * @param {unknown} [piece] - what the pages receive with the update; none means "read the present state".
   * @return {Promise<void>} ends when the adapter refreshed, which for WebSocket is when the pages
   * took the update or were dropped. By SSE it ends at once: decaf tells nothing about the reader.
   * Never rejects.
   */
  private publish(item: Followed, piece?: unknown): Promise<void> {
    if (item.gone) return Promise.resolve();
    const adapter = this.adapter();
    return adapter
      // An update is of no model.
      .context(UPDATE_EVENT, {}, undefined as never)
      .then((context) =>
        piece === undefined
          ? adapter.refresh(item.source.name, UPDATE_EVENT, item.id, context)
          : adapter.refresh(item.source.name, UPDATE_EVENT, item.id, { data: piece }, context)
      )
      .then(() => undefined)
      .catch((error: unknown) => {
        // Nobody listening yet is not a failure.
        this.log.for(this.publish).debug(`Update of "${item.source.name}" not sent: ${describeError(error)}`);
      });
  }
}
