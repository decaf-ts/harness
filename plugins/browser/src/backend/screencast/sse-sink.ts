/**
 * @module harness-browser/backend/screencast/sse-sink
 * @description Server-sent events over a raw HTTP response.
 * @summary The harness gateway can stream an observable, but it does not tell when the client
 * falls behind. Writing the response here keeps that signal, which bounds the waiting frames.
 */
import { SCREENCAST_PING_MS } from "../../shared/constants.js";
import type { BrowserServerEvent, IBrowserCloseEvent } from "../../shared/protocol.js";
import type { IBrowserViewSink } from "../../shared/view-source.js";

/** Response surface used by the stream. */
export interface ISseResponse {
  writeHead(status: number, headers: Record<string, string>): unknown;
  flushHeaders?(): void;
  write(chunk: string): boolean;
  end(): unknown;
  on(event: "close" | "drain", listener: () => void): unknown;
  off(event: "close" | "drain", listener: () => void): unknown;
  readonly writableEnded: boolean;
  readonly destroyed: boolean;
}

/**
 * @description One event stream: headers, named events, a comment every 15 s and the end.
 * @param {ISseResponse} response - response to stream on.
 * @class SseStream
 */
export class SseStream {
  private readonly ping: ReturnType<typeof setInterval>;

  constructor(private readonly response: ISseResponse) {
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    response.flushHeaders?.();
    this.ping = setInterval(() => this.write(": ping\n\n"), SCREENCAST_PING_MS);
    response.on("close", () => clearInterval(this.ping));
  }

  /** Sends one event; false when the client should drain first. */
  event(name: string, data: unknown): boolean {
    return this.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  /** Ends the stream. */
  end(): void {
    clearInterval(this.ping);
    if (!this.response.writableEnded) this.response.end();
  }

  /** Calls the listener when the client disconnects or the stream ends. */
  onClose(listener: () => void): void {
    this.response.on("close", listener);
  }

  /** Calls the listener each time the client caught up; returns its disposer. */
  onDrain(listener: () => void): () => void {
    this.response.on("drain", listener);
    return () => {
      this.response.off("drain", listener);
    };
  }

  private write(chunk: string): boolean {
    if (this.response.writableEnded || this.response.destroyed) return false;
    return this.response.write(chunk);
  }
}

/**
 * @description Viewer of one browser view behind an event stream.
 * @class SseViewSink
 */
export class SseViewSink implements IBrowserViewSink {
  constructor(private readonly stream: SseStream) {}

  send(event: BrowserServerEvent): boolean {
    return this.stream.event(event.t, event);
  }

  close(event: IBrowserCloseEvent): void {
    this.stream.event(event.t, event);
    this.stream.end();
  }

  onDrain(listener: () => void): () => void {
    return this.stream.onDrain(listener);
  }
}
