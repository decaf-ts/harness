/**
 * @module harness-browser/ui/browser-feed
 * @description Feed contract and HTTP/SSE feed factory used by the browser panel.
 */
import type { BrowserClientCommand, BrowserServerEvent } from "../shared/protocol.js";

/** Handlers a panel passes to a browser feed. */
export interface IBrowserFeedHandlers {
  /** Called when the feed is ready to receive an `open` command. */
  onOpen(): void;
  /** Called for every server event. */
  onEvent(event: BrowserServerEvent): void;
  /** Called when the feed closes. */
  onClose?(code: number, reason?: string): void;
}

/** Transport used by the browser panel (SSE + REST in production, fake feed in dev/specs). */
export interface IBrowserFeed {
  /** Opens the feed and registers its handlers. */
  open(handlers: IBrowserFeedHandlers): void;
  /** Sends one panel command to the backend. */
  send(command: BrowserClientCommand): void;
  /** Closes the feed and releases its resources. */
  close(): void;
}

/** Options of {@link createHttpBrowserFeed}. */
export interface IHttpBrowserFeedOptions {
  /** Base URL of the harness server (empty string for the current origin). */
  readonly baseUrl?: string;
  /** Session id of the view. */
  readonly sessionId: string;
  /** View id of the view. */
  readonly viewId: string;
  /** Optional bearer token for the REST command route. */
  readonly token?: string;
}

interface IEventSourceLike {
  onopen: ((event: Event) => void) | null;
  onerror: ((event: Event) => void) | null;
  addEventListener(type: string, listener: (event: MessageEvent) => void): void;
  close(): void;
}

const SERVER_EVENT_NAMES = [
  "state",
  "tabs",
  "agent",
  "frame",
  "dialog",
  "auth",
  "auth-end",
  "select",
  "cursor",
  "inspect",
  "inspect-pick",
  "perm-state",
  "perm-ask",
  "perm-ask-end",
  "error",
  "message",
] as const;

/**
 * @description Create the HTTP/SSE feed of the browser panel.
 * @param {IHttpBrowserFeedOptions} options - endpoint coordinates.
 * @returns {IBrowserFeed} feed instance.
 * @function createHttpBrowserFeed
 */
export function createHttpBrowserFeed(options: IHttpBrowserFeedOptions): IBrowserFeed {
  const base = (options.baseUrl ?? "").replace(/\/$/u, "");
  const view = `${base}/browser/view/${encodeURIComponent(options.sessionId)}/${encodeURIComponent(options.viewId)}`;
  let source: IEventSourceLike | undefined;
  let closed = false;
  let handlers: IBrowserFeedHandlers | undefined;

  const emitClose = (code: number): void => {
    if (closed) return;
    closed = true;
    handlers?.onClose?.(code);
  };

  return {
    open(next: IBrowserFeedHandlers): void {
      handlers = next;
      closed = false;
      if (typeof EventSource === "undefined") {
        emitClose(1011);
        return;
      }
      const stream = new EventSource(`${view}/stream`) as unknown as IEventSourceLike;
      source = stream;
      stream.onopen = (): void => {
        next.onOpen();
      };
      stream.onerror = (): void => {
        emitClose(1006);
      };
      for (const name of SERVER_EVENT_NAMES) {
        stream.addEventListener(name, (message: MessageEvent) => {
          let parsed: unknown;
          try {
            parsed = JSON.parse(String(message.data));
          } catch {
            return;
          }
          if (parsed === null || typeof parsed !== "object") return;
          const record = parsed as Record<string, unknown>;
          const event =
            typeof record["t"] === "string" ? record : name === "message" ? record : { ...record, t: name };
          next.onEvent(event as unknown as BrowserServerEvent);
        });
      }
    },
    send(command: BrowserClientCommand): void {
      if (closed || typeof fetch === "undefined") return;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (options.token) headers["authorization"] = `Bearer ${options.token}`;
      void fetch(`${view}/${encodeURIComponent(command.t)}`, {
        method: "POST",
        headers,
        body: JSON.stringify(command),
      }).catch(() => undefined);
    },
    close(): void {
      closed = true;
      source?.close();
      source = undefined;
    },
  };
}
