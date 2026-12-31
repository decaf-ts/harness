/**
 * @module harness-core/ui/connection/ConnectionAdapter
 * @description decaf's HTTP adapter for the updates entry of the server, by one type of connection.
 * @summary It has no Angular. It brings `for-http` and `axios`, so it is loaded by `import()` on the
 * first item observed, never at start.
 */
import { Adapter, type Observer, type ObserverFilter } from "@decaf-ts/core";
import { AxiosHttpAdapter } from "@decaf-ts/for-http/axios";
import {
  CONNECTION_TYPE,
  UPDATES_LIMITS,
  UPDATES_PATH,
  updatePiece,
  updateTopic,
  type ConnectionType,
  type UpdateOptions,
} from "@decaf-ts/harness/shared";
import { WebSocketDispatcher } from "./WebSocketDispatcher";

/** Where the server is and how to present oneself. */
export interface ConnectionOptions {
  /** Address of the server; empty for the one of the page. */
  readonly baseUrl: string;
  /** Bearer token, when configured; read at each connection. */
  readonly token?: () => string | undefined;
  /** Called when the connection falls, or no first update came in `UPDATES_LIMITS.helloMs`. */
  readonly onDropped?: () => void;
}

let created = 0;

function config({ baseUrl, token }: ConnectionOptions) {
  const page = globalThis.location?.href;
  const url = new URL(baseUrl || page, page);
  const path = baseUrl ? url.pathname.replace(/\/+$/, "") : "";
  return {
    protocol: url.protocol === "https:" ? ("https" as const) : ("http" as const),
    host: url.host,
    eventsListenerPath: `${path}${UPDATES_PATH}`,
    eventsSubscription: true,
    eventsReconnect: { delayMs: UPDATES_LIMITS.retryMinMs, maxDelayMs: UPDATES_LIMITS.retryMaxMs },
    eventHeaderResolver: (): Record<string, string> => {
      const bearer = token?.();
      return bearer ? { Authorization: `Bearer ${bearer}` } : {};
    },
  };
}

/** What is observed: one item, and what to call when it changed. */
export interface ObservedItem extends Observer {
  /** The topic, without the `.*` that decaf adds. */
  readonly class: string;
}

/** One item asked for: what decaf holds now, whether it stays while the page is hidden and its `lost` callback. */
interface AskedItem {
  readonly filter: ObserverFilter | undefined;
  readonly hidden: boolean;
  readonly lost?: () => void;
  /** Whether decaf's adapter holds the observer now. */
  live: boolean;
  /** Waits for the first `changed()` of the item; cleared once one arrived or the item left. */
  hello?: ReturnType<typeof setTimeout>;
}

/**
 * @description One connection of a page to the updates entry
 * @summary Observing an item asks for it; the first one opens the connection and the last one to
 * leave closes it. A lost connection is opened again, and the server then says each item once.
 * By SSE the connection may rest while the page is hidden: the items that did not ask to stay
 * leave decaf's adapter, which closes the stream when none is left, and stay in this list to be
 * observed again when the page is seen. An item with `hidden` stays observed, alone, while the
 * page is hidden; one asked for while resting is observed at once.
 * @class ConnectionAdapter
 * @extends AxiosHttpAdapter
 */
export class ConnectionAdapter extends AxiosHttpAdapter {
  /** Set after `super`, and read by `Dispatch` only on the first observer. */
  readonly type: ConnectionType;
  /** Bearer token, for the dispatcher that sends it in a message. */
  readonly token?: () => string | undefined;
  /** Called when the connection falls or an observed item receives no first update in time. */
  private readonly onDropped?: () => void;
  /** Items asked for, with their filters, whether observed through decaf now or resting. */
  private readonly asked = new Map<Observer, AskedItem>();
  /** Whether decaf's adapter has only the hidden items, or none, while the page is hidden. */
  private atRest = false;

  constructor(type: ConnectionType, options: ConnectionOptions) {
    const alias = `harness-updates-${type}-${++created}`;
    super(config(options), alias);
    this.type = type;
    this.token = options.token;
    this.onDropped = options.onDropped;
    // This adapter stores nothing: it must not become the current one of decaf.
    Adapter.unregister(alias);
  }

  /** decaf's `HttpDispatcher` for SSE, {@link WebSocketDispatcher} for WebSocket. */
  override Dispatch(): ReturnType<AxiosHttpAdapter["Dispatch"]> {
    return this.type === CONNECTION_TYPE.WEBSOCKET
      ? (new WebSocketDispatcher() as unknown as ReturnType<AxiosHttpAdapter["Dispatch"]>)
      : // PERSISTENT-CONNECTION: decaf's event stream of the updates entry, one for each page that asks for this type, and one for each plugin with its own.
        super.Dispatch();
  }

  override observe(observer: Observer, filter?: ObserverFilter, options?: UpdateOptions) {
    const entry: AskedItem = {
      filter,
      hidden: options?.hidden === true,
      ...(options?.lost ? { lost: options.lost } : {}),
      live: false,
    };
    this.asked.set(observer, entry);
    if (this.atRest && !entry.hidden) return () => this.unObserve(observer);
    super.observe(observer, filter);
    entry.live = true;
    this.waitFirst(observer, entry);
    return () => this.unObserve(observer);
  }

  override unObserve(observer: Observer): void {
    const entry = this.asked.get(observer);
    this.asked.delete(observer);
    if (entry) this.clearWait(entry);
    if (!entry?.live) return;
    entry.live = false;
    if (!this.atRest) {
      super.unObserve(observer);
      return;
    }
    Adapter.prototype.unObserve.call(this, observer);
    if (this.hasLive()) this.sync();
  }

  /**
   * @description Tells every live item that the connection fell
   * @summary Called by {@link WebSocketDispatcher} when its socket closes: a WebSocket page knows
   * its connection fell at once. By SSE decaf reopens the stream without telling the page, so
   * this never runs there; on SSE only a missing first `changed()` in `UPDATES_LIMITS.helloMs`
   * is noticed, for a refused item as well.
   * @return {void}
   */
  lost(): void {
    for (const [observer, entry] of [...this.asked]) {
      if (this.asked.get(observer) !== entry || !entry.live) continue;
      this.clearWait(entry);
      entry.lost?.();
    }
    this.onDropped?.();
  }

  /**
   * @description Lets go of the connection, or takes it back, while the page is hidden
   * @summary By SSE a hidden page closes its stream and keeps its items; an item that asked
   * with `hidden` stays observed alone, since it holds one of the six. Seen again, every item
   * is observed again and the server says each one once. By WebSocket it does nothing.
   * Items leave through decaf's `Adapter.unObserve`, not the HTTP adapter's: the HTTP one syncs
   * after each change and would post a subscribe with the adapter already detached (no bearer
   * token). When an item stays, one list is sent, with the token; when none stays, the list is
   * closed and no subscribe is sent.
   * @param {boolean} hidden - whether the page is hidden.
   */
  rest(hidden: boolean): void {
    if (this.type !== CONNECTION_TYPE.SSE || this.atRest === hidden) return;
    this.atRest = hidden;
    if (hidden) {
      let left = false;
      for (const [observer, entry] of [...this.asked]) {
        if (entry.hidden || !entry.live) continue;
        this.clearWait(entry);
        Adapter.prototype.unObserve.call(this, observer);
        entry.live = false;
        left = true;
      }
      if (left && this.hasLive()) this.sync();
      return;
    }
    for (const [observer, entry] of this.asked) {
      if (entry.live) continue;
      super.observe(observer, entry.filter);
      entry.live = true;
      this.waitFirst(observer, entry);
    }
  }

  /** Whether decaf's adapter holds at least one item now. */
  private hasLive(): boolean {
    return [...this.asked.values()].some((entry) => entry.live);
  }

  /** Starts the wait for the first `changed()` of a live item that asked to be told of a loss. */
  private waitFirst(observer: Observer, entry: AskedItem): void {
    this.clearWait(entry);
    if (!entry.lost && !this.onDropped) return;
    entry.hello = setTimeout(() => {
      entry.hello = undefined;
      if (this.asked.get(observer) !== entry || !entry.live) return;
      entry.lost?.();
      this.onDropped?.();
    }, UPDATES_LIMITS.helloMs);
  }

  /** Ends the wait for the first `changed()` of an item. */
  private clearWait(entry: AskedItem | undefined): void {
    if (entry?.hello === undefined) return;
    clearTimeout(entry.hello);
    entry.hello = undefined;
  }

  /** Sends the shorter list once, while decaf's adapter is still attached and has the token. */
  private sync(): void {
    const dispatch = (this as unknown as {
      dispatch?: { syncSubscriptions?: (force?: boolean) => Promise<void> };
    }).dispatch;
    void dispatch?.syncSubscriptions?.()?.catch(() => undefined);
  }

  /**
   * @description Tells when one item changed
   * @param {string} name - what is listened to.
   * @param {string} id - the item.
   * @param {function(unknown=): void} changed - called once when the item is watched, then on each
   * change, with the piece the update carried or with nothing.
   * @param {UpdateOptions} [options] - `hidden: true` keeps the item alone on the SSE connection
   * while the page is hidden; `lost` is called when the connection falls (WebSocket) or when no
   * first `changed()` came in `UPDATES_LIMITS.helloMs` (both types).
   * @return {function(): void} stops, once.
   */
  item(name: string, id: string, changed: (data?: unknown) => void, options?: UpdateOptions): () => void {
    const topic = updateTopic(name, id);
    const encoded = topic.slice(topic.lastIndexOf(".") + 1);
    const observer: ObservedItem = {
      class: topic,
      refresh: async (...args: unknown[]) => {
        this.clearWait(this.asked.get(observer));
        changed(updatePiece(args[3]));
      },
    };
    this.observe(observer, (table, _event, ...[key]) => table === name && key === encoded, options);
    let observed = true;
    return () => {
      if (!observed) return;
      observed = false;
      this.unObserve(observer);
    };
  }

  /** The topics of every observed item, as decaf's dispatcher writes them. */
  topics(): string[] {
    return [...new Set([...this.asked.keys()].map((observer) => `${(observer as ObservedItem).class}.*`))].sort();
  }
}
