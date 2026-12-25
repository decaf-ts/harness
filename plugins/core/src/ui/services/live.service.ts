/**
 * @module harness-core/ui/services/live
 * @description The one live connection of the browser tab.
 * @summary One WebSocket (`/live`) carries every live stream of the page. The service keeps the list
 * of what is open, connects again without a last try and opens it all again; it stays connected while
 * the tab is hidden. Screens use it through a class that extends `DcfHarnessLiveStream`, never directly.
 * While {@link LIVE_TRANSPORT} is `"sse"` nothing calls it and it opens nothing.
 */
import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, InjectionToken, inject } from "@angular/core";
import {
  HarnessError,
  LIVE_CODE,
  LIVE_LIMITS,
  LIVE_PATH,
  LIVE_VERSION,
  type LiveClientFrame,
  type LiveItemMeta,
  type LiveServerFrame,
} from "@decaf-ts/harness/shared";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@harness/ui";

/** What carries the live streams of the tab. */
export type LiveTransport = "sse" | "socket";

/** The one switch between the event streams of today and the WebSocket, for the whole tab. */
export const LIVE_TRANSPORT = new InjectionToken<LiveTransport>("LIVE_TRANSPORT", {
  providedIn: "root",
  factory: () => "sse",
});

/** What a screen does with a stream. */
export interface LiveSink<D> {
  /** The source is connected: before the first item, and again after a reconnection. */
  opened?(again: boolean, seq?: number): void;
  item(data: D, meta: LiveItemMeta): void;
  /** It ended and does not come back by itself. After a refusal for good the tab or {@link DcfHarnessLiveService.retry} tries again; do not open another stream from here. */
  ended?(error?: HarnessError): void;
}

/** An open stream, as its screen holds it. */
export interface LiveHandle {
  /** Ends when the source is connected for the first time; rejects when it is refused or closed before. */
  readonly ready: Promise<void>;
  close(): void;
}

/** One stream of the list, kept over the reconnections. */
interface OpenStream {
  readonly name: string;
  readonly params: unknown;
  readonly sink: LiveSink<any>;
  readonly resolve: () => void;
  readonly reject: (error: HarnessError) => void;
  /** Id on the present socket; another at each opening, so a late frame of the last one is nobody's. */
  id?: number;
  /** Order of the last item given. */
  last?: number;
  connected: boolean;
  /** Openings that ended for reading slowly, in a row. */
  slow: number;
  openedAt: number;
  /** Whether `ended` already told this stream of the present refusal. */
  told: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

/** Wait before the try number `tries`: doubling, and up to a fifth earlier so tabs do not arrive together. */
function pause(tries: number): number {
  const full = Math.min(LIVE_LIMITS.retryMaxMs, LIVE_LIMITS.retryMinMs * 2 ** Math.min(tries, 10));
  return full * (1 - Math.random() * 0.2);
}

/** Runs what a screen gave; its failure is reported and never stops the other streams. */
function tell(call: () => void): void {
  try {
    call();
  } catch (error) {
    queueMicrotask(() => {
      throw error;
    });
  }
}

/**
 * @description The live connection of the tab
 * @class DcfHarnessLiveService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessLiveService {
  /** What carries the streams; fixed while the page lives. */
  readonly transport = inject(LIVE_TRANSPORT);

  private readonly document = inject(DOCUMENT);
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  private readonly streams = new Set<OpenStream>();
  private readonly byId = new Map<number, OpenStream>();
  private socket: WebSocket | null = null;
  private ready = false;
  /** Why the server refused this page: only the user, or showing the tab, tries again. */
  private refused: HarnessError | null = null;
  private listening = false;
  private tries = 0;
  private lastId = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  /** Waits for `ready`, then for the answer to a `probe`. */
  private answerTimer?: ReturnType<typeof setTimeout>;
  /** True while a refusal is being told, so a screen that opens from `ended` cannot loop. */
  private notifying = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.destroy());
  }

  /**
   * Opens a stream and keeps it open over the reconnections, until it is closed or ends for good.
   * @param {string} name - name of the stream on the server.
   * @param {unknown} params - what the stream asks for.
   * @param {LiveSink} sink - what to do with it.
   * @return {LiveHandle} closes it.
   * @method
   */
  open<D>(name: string, params: unknown, sink: LiveSink<D>): LiveHandle {
    let resolve!: () => void;
    let reject!: (error: HarnessError) => void;
    const ready = new Promise<void>((done, failed) => {
      resolve = done;
      reject = failed;
    });
    // Whoever does not wait for it is told by `ended`.
    ready.catch(() => undefined);
    const stream: OpenStream = {
      name,
      params,
      sink,
      resolve,
      reject,
      connected: false,
      slow: 0,
      openedAt: 0,
      told: false,
    };
    this.streams.add(stream);
    this.listen();
    const { refused } = this;
    if (refused) {
      if (this.notifying) {
        // A screen opening from `ended` of the same refusal is not told again.
        stream.told = true;
      } else queueMicrotask(() => this.streams.has(stream) && this.sayLateRefused(stream, refused));
    } else if (this.ready) this.ask(stream);
    else this.connect();
    return { ready, close: () => this.close(stream) };
  }

  /** Tries to connect now, also after the server refused this page. */
  retry(): void {
    this.refused = null;
    for (const stream of this.streams) stream.told = false;
    if (this.ready) this.probe();
    else if (!this.socket) this.connect();
  }

  private readonly onVisible = (): void => {
    if (this.document.visibilityState !== "hidden") this.retry();
  };

  private readonly onOnline = (): void => {
    if (!this.refused) this.retry();
  };

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    this.document.addEventListener("visibilitychange", this.onVisible);
    this.document.defaultView?.addEventListener("online", this.onOnline);
  }

  private destroy(): void {
    this.document.removeEventListener("visibilitychange", this.onVisible);
    this.document.defaultView?.removeEventListener("online", this.onOnline);
    for (const stream of [...this.streams]) this.close(stream);
    clearTimeout(this.retryTimer);
    this.drop()?.close(1000);
  }

  private connect(): void {
    if (this.socket || this.refused || !this.streams.size) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    let socket: WebSocket;
    try {
      const url = new URL(`${this.baseUrl.replace(/\/+$/, "")}${LIVE_PATH}`, this.document.baseURI || undefined);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      // PERSISTENT-CONNECTION: the one live connection of the browser tab, open for the whole life of the page, hidden or not.
      socket = new WebSocket(url.href);
    } catch {
      this.again();
      return;
    }
    this.socket = socket;
    const lost = (code?: number): void => {
      if (this.socket !== socket) return;
      this.drop();
      if (code === LIVE_CODE.token || code === LIVE_CODE.version) this.refuse(code);
      else this.again();
    };
    socket.onopen = () => {
      const token = this.token?.();
      this.say({ t: "hello", v: LIVE_VERSION, ...(token ? { token } : {}) });
    };
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket) return;
      let frame: LiveServerFrame;
      try {
        frame = JSON.parse(String(data)) as LiveServerFrame;
      } catch {
        lost();
        socket.close();
        return;
      }
      this.receive(frame);
    };
    socket.onclose = ({ code }) => lost(code);
    // `close` follows.
    socket.onerror = () => undefined;
    // An address that swallows the connection would hold the tries for minutes.
    this.answerWithin(LIVE_LIMITS.retryMaxMs, socket);
  }

  /** Forgets the present socket, whose late events are nobody's. */
  private drop(): WebSocket | null {
    const socket = this.socket;
    this.socket = null;
    this.ready = false;
    clearTimeout(this.answerTimer);
    this.answerTimer = undefined;
    this.byId.clear();
    for (const stream of this.streams) {
      stream.id = undefined;
      clearTimeout(stream.timer);
      stream.timer = undefined;
    }
    return socket;
  }

  private again(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), pause(this.tries++));
  }

  private refuse(code: number): void {
    const error = (this.refused = new HarnessError(
      code === LIVE_CODE.token
        ? "The server refused the access token of this page"
        : "This page is of another version than the server; load it again",
      "LiveRefusedError",
      code
    ));
    for (const stream of [...this.streams]) this.sayRefused(stream, error);
  }

  /** The stream stays in the list: {@link retry} opens it if the server accepts the page then. */
  private sayRefused(stream: OpenStream, error: HarnessError): void {
    stream.reject(error);
    if (stream.told) return;
    stream.told = true;
    this.notifyEnded(stream, error);
  }

  /**
   * A stream opened while the server still refuses the page: its `ended` is told, but `ready`
   * waits for the next try. Rejecting it here would let a screen that opens again from
   * `ready.catch` spin without time passing.
   */
  private sayLateRefused(stream: OpenStream, error: HarnessError): void {
    if (!this.streams.has(stream) || this.refused !== error || stream.told) return;
    stream.told = true;
    this.notifyEnded(stream, error);
  }

  private notifyEnded(stream: OpenStream, error: HarnessError): void {
    this.notifying = true;
    try {
      tell(() => stream.sink.ended?.(error));
    } finally {
      this.notifying = false;
    }
  }

  private probe(): void {
    if (this.answerTimer !== undefined) return;
    this.say({ t: "probe" });
    this.answerWithin(LIVE_LIMITS.probeMs, this.socket!);
  }

  private answerWithin(ms: number, socket: WebSocket): void {
    clearTimeout(this.answerTimer);
    this.answerTimer = setTimeout(() => {
      if (this.socket !== socket) return;
      const wasReady = this.ready;
      this.drop();
      // It may be a dead address: its `close` event can take minutes, so nothing waits for it.
      socket.close();
      if (wasReady) this.connect();
      else this.again();
    }, ms);
  }

  private receive(frame: LiveServerFrame): void {
    // A page shown while a large frame is being delivered gets frames before the answer to its probe.
    if (this.answerTimer !== undefined && this.ready) this.answerWithin(LIVE_LIMITS.probeMs, this.socket!);
    if (frame.t === "ready" || frame.t === "alive") {
      clearTimeout(this.answerTimer);
      this.answerTimer = undefined;
      if (frame.t === "alive") return;
      this.ready = true;
      this.tries = 0;
      for (const stream of [...this.streams]) this.ask(stream);
      return;
    }
    const stream = this.byId.get(frame.id);
    if (!stream) return;
    switch (frame.t) {
      case "opened": {
        const again = stream.connected;
        stream.connected = true;
        stream.openedAt = Date.now();
        stream.last ??= frame.seq;
        stream.resolve();
        tell(() => stream.sink.opened?.(again, frame.seq));
        break;
      }
      case "item": {
        const { data, event, seq } = frame;
        if (seq !== undefined) {
          if (stream.last !== undefined && seq <= stream.last) return;
          stream.last = seq;
        }
        tell(() => stream.sink.item(data, { event, seq }));
        break;
      }
      case "end":
        this.finish(stream);
        break;
      case "error":
        if (frame.code === LIVE_CODE.slow) this.askLater(stream);
        else this.finish(stream, new HarnessError(frame.message, frame.name, frame.code));
        break;
    }
  }

  private ask(stream: OpenStream): void {
    stream.openedAt = 0;
    const id = ++this.lastId;
    const { name, params, last: after } = stream;
    const frame: LiveClientFrame = { t: "open", id, name, params, ...(after !== undefined ? { after } : {}) };
    if (new TextEncoder().encode(JSON.stringify(frame)).byteLength > LIVE_LIMITS.frameBytes) {
      const error = new HarnessError(
        `The live stream "${name.slice(0, 64)}" asks for more than ${LIVE_LIMITS.frameBytes} bytes in one frame`,
        "LiveFrameTooLargeError",
        413
      );
      queueMicrotask(() => {
        if (this.streams.has(stream) && stream.id === undefined) this.finish(stream, error);
      });
      return;
    }
    stream.id = id;
    this.byId.set(id, stream);
    this.say(frame);
  }

  /** The server dropped a stream this page did not read: a pause, then it recovers as after a cut. */
  private askLater(stream: OpenStream): void {
    if (stream.id !== undefined) this.byId.delete(stream.id);
    stream.id = undefined;
    if (stream.openedAt > 0 && Date.now() - stream.openedAt > LIVE_LIMITS.retryMaxMs) stream.slow = 0;
    stream.openedAt = 0;
    stream.timer = setTimeout(() => this.ask(stream), pause(stream.slow++));
  }

  private finish(stream: OpenStream, error?: HarnessError): void {
    this.forget(stream);
    stream.reject(error ?? new HarnessError(`The live stream "${stream.name}" ended`, "LiveEndedError", 410));
    tell(() => stream.sink.ended?.(error));
  }

  private close(stream: OpenStream): void {
    if (!this.streams.has(stream)) return;
    const { id } = stream;
    this.forget(stream);
    if (id !== undefined) this.say({ t: "cancel", id });
    stream.reject(new HarnessError(`The live stream "${stream.name}" was closed`, "LiveClosedError", 499));
  }

  private forget(stream: OpenStream): void {
    this.streams.delete(stream);
    if (stream.id !== undefined) this.byId.delete(stream.id);
    clearTimeout(stream.timer);
  }

  private say(frame: LiveClientFrame): void {
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify(frame));
  }
}
