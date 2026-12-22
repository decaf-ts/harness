/**
 * @module harness-browser/ui/browser-feed
 * @description Feed contract and HTTP/SSE feed factory used by the browser panel.
 */
import { BROWSER_BACKEND_UNAVAILABLE_CODE, BROWSER_VIEW_PATH } from "../shared/constants.js";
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
  /** Optional session id associated with the view (agent-driven browser binding). */
  readonly sessionId?: string;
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
  "close",
  "message",
] as const;

/**
 * @description Map an HTTP response status to a browser-panel close code where SSE allows it.
 * @param {number} status - HTTP status reported by the transport.
 * @returns {number | undefined} close code, or undefined when not classifiable.
 * @function closeCodeForHttpStatus
 */
export function closeCodeForHttpStatus(status: number): number | undefined {
  if (!Number.isFinite(status) || status <= 0) return undefined;
  if (status === 404 || status === 410) return 4404;
  if (status === 4503) return 4503;
  if (status === 409 || status === 423 || status === 429 || status === 503) return 1013;
  if (status === 502 || status === 504) return 1012;
  if (status >= 500) return 1011;
  return undefined;
}

/**
 * @description Map a server-side close/error code to a WebSocket-style close code.
 * @param {string} code - server reason (`session-gone`, `no-chrome`, `restarted`, ...).
 * @returns {number | undefined} close code, or undefined when not a close reason.
 * @function closeCodeForServerCode
 */
export function closeCodeForServerCode(code: string): number | undefined {
  switch (code) {
    case "session-gone":
    case "gone":
      return 4404;
    case "no-chrome":
      return 4503;
    case "restarted":
      return 1012;
    case "busy":
    case "too-many":
      return 1013;
    default:
      return undefined;
  }
}

function eventStatus(event: Event): number | undefined {
  const record = event as unknown as { status?: unknown; target?: { status?: unknown } };
  const status = record.status ?? record.target?.status;
  return typeof status === "number" ? status : undefined;
}

function parseEventData(message: MessageEvent): Record<string, unknown> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(message.data));
  } catch {
    return undefined;
  }
  return parsed !== null && typeof parsed === "object" ? (parsed as Record<string, unknown>) : undefined;
}

/**
 * @description Create the HTTP/SSE feed of the browser panel.
 * @summary URLs are view-scoped: `/browser/view/:viewId/stream` and
 * `/browser/view/:viewId/:command`, with an optional `?sessionId=...` query parameter when the
 * view is associated with a session. A transport error before the stream opens probes the
 * stream route once; when the server answers 404 for a missing route (`Cannot GET`), the feed
 * closes with {@link BROWSER_BACKEND_UNAVAILABLE_CODE} (`backend-unavailable`) instead of
 * looping on 1006.
 * @param {IHttpBrowserFeedOptions} options - endpoint coordinates.
 * @returns {IBrowserFeed} feed instance.
 * @function createHttpBrowserFeed
 */
export function createHttpBrowserFeed(options: IHttpBrowserFeedOptions): IBrowserFeed {
  const base = (options.baseUrl ?? "").replace(/\/$/u, "");
  const view = `${base}${BROWSER_VIEW_PATH}/${encodeURIComponent(options.viewId)}`;
  const query = options.sessionId ? `?sessionId=${encodeURIComponent(options.sessionId)}` : "";
  let source: IEventSourceLike | undefined;
  let closed = false;
  let handlers: IBrowserFeedHandlers | undefined;

  const closeSource = (): void => {
    const current = source;
    source = undefined;
    current?.close();
  };

  const emitClose = (code: number, reason?: string): void => {
    if (closed) return;
    closed = true;
    closeSource();
    handlers?.onClose?.(code, reason);
  };

  const handleServerEvent = (name: string, next: IBrowserFeedHandlers, message: MessageEvent): void => {
    const record = parseEventData(message);
    if (record === undefined) return;
    if (name === "close") {
      const numeric = typeof record["code"] === "number" ? (record["code"] as number) : undefined;
      const mapped =
        numeric ??
        closeCodeForServerCode(String(record["reason"] ?? record["code"] ?? "")) ??
        (typeof record["t"] === "string" ? closeCodeForServerCode(record["t"]) : undefined) ??
        1006;
      const reason = typeof record["reason"] === "string" ? record["reason"] : typeof record["message"] === "string" ? record["message"] : undefined;
      emitClose(mapped, reason);
      return;
    }
    const event =
      typeof record["t"] === "string" ? record : name === "message" ? record : { ...record, t: name };
    next.onEvent(event as unknown as BrowserServerEvent);
    if (name === "error" && typeof record["code"] === "string") {
      const mapped = closeCodeForServerCode(record["code"]);
      if (mapped !== undefined) {
        const reason = typeof record["message"] === "string" ? record["message"] : undefined;
        emitClose(mapped, reason);
      }
    }
  };

  return {
    open(next: IBrowserFeedHandlers): void {
      closeSource();
      handlers = next;
      closed = false;
      if (typeof EventSource === "undefined") {
        emitClose(1011);
        return;
      }
      const stream = new EventSource(`${view}/stream${query}`) as unknown as IEventSourceLike;
      source = stream;
      let opened = false;
      let probing = false;
      // EventSource hides the HTTP status on a failed handshake; probe the stream route once so a
      // missing backend route reports "unavailable" instead of looping on 1006 reconnects.
      const probeUnavailable = async (): Promise<void> => {
        if (probing) return;
        probing = true;
        const controller = typeof AbortController === "undefined" ? undefined : new AbortController();
        const timer = controller === undefined ? undefined : setTimeout(() => controller.abort(), 2000);
        try {
          const response = await fetch(`${view}/stream${query}`, {
            method: "GET",
            headers: { accept: "text/event-stream" },
            ...(controller ? { signal: controller.signal } : {}),
          });
          if (closed || handlers !== next) return;
          if (response.status === 404) {
            const body = await response.text();
            if (/Cannot (GET|POST)/u.test(body)) {
              emitClose(BROWSER_BACKEND_UNAVAILABLE_CODE, "backend-unavailable");
              return;
            }
          }
          void response.body?.cancel?.().catch(() => undefined);
        } catch {
          if (closed || handlers !== next) return;
        } finally {
          if (timer !== undefined) clearTimeout(timer);
          probing = false;
        }
        if (!closed && handlers === next) emitClose(1006);
      };
      stream.onopen = (): void => {
        opened = true;
        next.onOpen();
      };
      stream.onerror = (event: Event): void => {
        // A server event named "error" arrives here too; its listener below handles it.
        if ("data" in event) return;
        const status = eventStatus(event);
        if (status !== undefined) {
          emitClose(closeCodeForHttpStatus(status) ?? 1011);
          return;
        }
        if (!opened) {
          void probeUnavailable();
          return;
        }
        emitClose(1006);
      };
      for (const name of SERVER_EVENT_NAMES) {
        stream.addEventListener(name, (message: MessageEvent) => {
          if (closed || source !== stream) return;
          handleServerEvent(name, next, message);
        });
      }
    },
    send(command: BrowserClientCommand): void {
      if (closed || typeof fetch === "undefined") return;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (options.token) headers["authorization"] = `Bearer ${options.token}`;
      void fetch(`${view}/${encodeURIComponent(command.t)}${query}`, {
        method: "POST",
        headers,
        body: JSON.stringify(command),
      }).catch(() => undefined);
    },
    close(): void {
      closed = true;
      closeSource();
    },
  };
}
