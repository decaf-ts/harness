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
} from "@decaf-ts/harness/shared";
import { WebSocketDispatcher } from "./WebSocketDispatcher";

/** Where the server is and how to present oneself. */
export interface ConnectionOptions {
  /** Address of the server; empty for the one of the page. */
  readonly baseUrl: string;
  /** Bearer token, when configured; read at each connection. */
  readonly token?: () => string | undefined;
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

/**
 * @description One connection of a page to the updates entry
 * @summary Observing an item asks for it; the first one opens the connection and the last one to
 * leave closes it. A lost connection is opened again, and the server then says each item once.
 * By SSE the connection may rest while the page is hidden: every item leaves decaf's adapter,
 * which closes the stream, and stays in this list to be observed again when the page is seen.
 * @class ConnectionAdapter
 * @extends AxiosHttpAdapter
 */
export class ConnectionAdapter extends AxiosHttpAdapter {
  /** Set after `super`, and read by `Dispatch` only on the first observer. */
  readonly type: ConnectionType;
  /** Bearer token, for the dispatcher that sends it in a message. */
  readonly token?: () => string | undefined;
  /** Items asked for, with their filters, whether observed through decaf now or resting. */
  private readonly asked = new Map<Observer, ObserverFilter | undefined>();
  /** Whether decaf's adapter has none of {@link asked} while the page is hidden. */
  private atRest = false;

  constructor(type: ConnectionType, options: ConnectionOptions) {
    const alias = `harness-updates-${type}-${++created}`;
    super(config(options), alias);
    this.type = type;
    this.token = options.token;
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

  override observe(observer: Observer, filter?: ObserverFilter) {
    this.asked.set(observer, filter);
    return this.atRest ? () => this.unObserve(observer) : super.observe(observer, filter);
  }

  override unObserve(observer: Observer): void {
    this.asked.delete(observer);
    if (!this.atRest) super.unObserve(observer);
  }

  /**
   * @description Lets go of the connection, or takes it back, while the page is hidden
   * @summary By SSE a hidden page closes its stream and keeps its items; seen again, every
   * item is observed again and the server says each one once. By WebSocket it does nothing.
   * Resting closes the whole session at once: it leaves through decaf's `Adapter.unObserve`,
   * not the HTTP adapter's, whose per-observer subscription sync would post a subscribe while
   * the last item leaves, with the adapter already detached (no bearer token).
   * @param {boolean} hidden - whether the page is hidden.
   */
  rest(hidden: boolean): void {
    if (this.type !== CONNECTION_TYPE.SSE || this.atRest === hidden) return;
    this.atRest = hidden;
    if (hidden) {
      for (const observer of [...this.asked.keys()]) Adapter.prototype.unObserve.call(this, observer);
    } else {
      for (const [observer, filter] of this.asked) super.observe(observer, filter);
    }
  }

  /**
   * @description Tells when one item changed
   * @param {string} name - what is listened to.
   * @param {string} id - the item.
   * @param {function(unknown=): void} changed - called once when the item is watched, then on each
   * change, with the piece the update carried or with nothing.
   * @return {function(): void} stops, once.
   */
  item(name: string, id: string, changed: (data?: unknown) => void): () => void {
    const topic = updateTopic(name, id);
    const encoded = topic.slice(topic.lastIndexOf(".") + 1);
    const observer: ObservedItem = { class: topic, refresh: async (...args: unknown[]) => changed(updatePiece(args[3])) };
    this.observe(observer, (table, _event, ...[key]) => table === name && key === encoded);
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
