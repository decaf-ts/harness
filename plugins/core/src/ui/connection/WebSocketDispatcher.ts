/**
 * @module harness-core/ui/connection/WebSocketDispatcher
 * @description decaf's event dispatch over a WebSocket: connect, ask, deliver, connect again. No Angular.
 */
import { Dispatch } from "@decaf-ts/core";
import { UPDATES_LIMITS, UPDATE_EVENT } from "@decaf-ts/harness/shared";
import type { ConnectionAdapter } from "./ConnectionAdapter";

/**
 * @description The WebSocket side of {@link ConnectionAdapter}
 * @summary One socket for all the items of the adapter. The first message carries the token and the
 * list of topics, the next ones the list only. After a drop it connects again, waiting 1 s, doubled
 * up to 10 s until the server says something: a socket that opens and is refused (token) keeps
 * the wait growing.
 * @class WebSocketDispatcher
 * @extends Dispatch
 */
export class WebSocketDispatcher extends Dispatch<ConnectionAdapter> {
  private socket?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private wait: number = UPDATES_LIMITS.retryMinMs;
  /** The list last sent on the socket in use; nothing before its first message. */
  private sent?: string;
  private sending = false;

  protected override async initialize(): Promise<void> {
    if (!this.adapter || this.initialized) return;
    this.initialized = true;
    this.connect();
  }

  /**
   * @description Sends the list of topics when it changed
   * @summary Changes made in the same turn go in one message.
   * @return {Promise<void>} resolves once scheduled.
   */
  async syncSubscriptions(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    queueMicrotask(() => {
      this.sending = false;
      this.send();
    });
  }

  override async close(...args: Parameters<Dispatch<ConnectionAdapter>["close"]>): Promise<void> {
    // Synchronously: the adapter may be observed again before this returns.
    const socket = this.socket;
    this.socket = undefined;
    this.initialized = false;
    this.sent = undefined;
    this.wait = UPDATES_LIMITS.retryMinMs;
    clearTimeout(this.retry);
    socket?.close();
    await super.close(...args);
  }

  private send(): void {
    const socket = this.socket;
    const adapter = this.adapter;
    if (!adapter || !socket || socket.readyState !== socket.OPEN) return;
    const topics = adapter.topics();
    const signature = JSON.stringify(topics);
    if (signature === this.sent) return;
    const token = this.sent === undefined ? adapter.token?.() : undefined;
    this.sent = signature;
    socket.send(JSON.stringify({ ...(token ? { token } : {}), topics }));
  }

  private connect(): void {
    const adapter = this.adapter;
    if (!adapter) return;
    const { protocol, host, eventsListenerPath } = adapter.config;
    const url = `${protocol === "https" ? "wss" : "ws"}://${host}${eventsListenerPath}`;
    // PERSISTENT-CONNECTION: the WebSocket of the updates entry, one for each page that asks for this type, and one for each plugin with its own.
    const socket = new WebSocket(url);
    this.socket = socket;
    this.sent = undefined;
    socket.onopen = () => this.send();
    socket.onmessage = (message) => {
      // Not on open: the token is judged after it.
      this.wait = UPDATES_LIMITS.retryMinMs;
      void this.deliver(String(message.data));
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      this.adapter?.lost();
      this.retry = setTimeout(() => this.connect(), this.wait);
      this.wait = Math.min(this.wait * 2, UPDATES_LIMITS.retryMaxMs);
    };
  }

  private async deliver(text: string): Promise<void> {
    if (!this.adapter) return;
    const { log, ctxArgs } = (await this.logCtx([] as never, UPDATE_EVENT, true)).for(this.deliver);
    try {
      const [name, event, id, value] = JSON.parse(text) as [string, string, string, unknown?];
      if (value === undefined) await this.updateObservers(name, event, id, ...ctxArgs);
      else await this.updateObservers(name, event, id, value, ...ctxArgs);
    } catch (error: unknown) {
      log.error(`Could not deliver an update: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
