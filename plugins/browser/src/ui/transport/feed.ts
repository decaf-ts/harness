/**
 * @module harness-browser/ui/transport/feed
 * @description Feed contract and HTTP feed factory used by the browser panel.
 */
import { observeSourceItem } from "@decaf-ts/harness/shared";
import type { HarnessUpdates } from "@decaf-ts/harness-core/ui/shell";
import {
  BROWSER_BACKEND_UNAVAILABLE_CODE,
  BROWSER_CHROME_STATUS_PATH,
  BROWSER_SESSIONS_PATH,
  BROWSER_STATUS_TIMEOUT_MS,
  BROWSER_UNAUTHORIZED_CODE,
  BROWSER_VIEW_PATH,
  BROWSER_VIEW_UPDATES,
} from "../../shared/constants.js";
import type { BrowserClientCommand, BrowserServerEvent } from "../../shared/protocol.js";
import { browserViewId } from "../../shared/view-source.js";

/** Handlers a panel passes to a browser feed. */
export interface IBrowserFeedHandlers {
  /** Called when the feed is ready to receive an `open` command. */
  onOpen(): void;
  /** Called for every server event. */
  onEvent(event: BrowserServerEvent): void;
  /** Called when the feed closes. */
  onClose?(code: number, reason?: string): void;
}

/** Transport used by the browser panel (updates entry + REST in production, fake feed in dev/specs). */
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
  /** Optional bearer token of the commands, sent as a header. */
  readonly token?: string;
  /** The updates entry of the plugin's injector, carrying the `BrowserView` item of the view. */
  readonly updates: HarnessUpdates;
}

/** The headers that authenticate a request. */
export function authorization(token: string | undefined): Record<string, string> {
  return token ? { authorization: `Bearer ${token}` } : {};
}

/**
 * @description Map an HTTP response status to a browser-panel close code where SSE allows it.
 * @param {number} status - HTTP status reported by the transport.
 * @returns {number | undefined} close code, or undefined when not classifiable.
 * @function closeCodeForHttpStatus
 */
export function closeCodeForHttpStatus(status: number): number | undefined {
  if (!Number.isFinite(status) || status <= 0) return undefined;
  if (status === 401 || status === 403) return BROWSER_UNAUTHORIZED_CODE;
  // The routes of a disabled or missing backend.
  if (status === 404) return BROWSER_BACKEND_UNAVAILABLE_CODE;
  if (status === 410) return 4404;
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
      return 1013;
    default:
      return undefined;
  }
}

/**
 * @description Create the feed of the browser panel
 * @summary Observes the `BrowserView` updates item of the view, whose id is its JSON
 * `[viewId, sessionId]`; commands go to `/browser/view/:viewId/:command`, with an optional
 * `?sessionId=...` query parameter when the view is associated with a session. `changed()` or the
 * first piece opens the feed (`onOpen`); a `changed()` after the first opens closes with `1012`
 * so the panel connects again, and a `close` piece, an `error` piece with a close reason or `lost`
 * close it once with its code. The feed does not connect again: the panel does, unless the server
 * refused the token or has no backend. A lost connection asks the status route before closing,
 * within `BROWSER_STATUS_TIMEOUT_MS`, so a refused token (`401`) and a missing backend (`404`) keep
 * their codes; any other answer or a silent status route closes with `1006`.
 * @param {IHttpBrowserFeedOptions} options - endpoint coordinates and updates entry.
 * @returns {IBrowserFeed} feed instance.
 * @function createHttpBrowserFeed
 */
export function createHttpBrowserFeed(options: IHttpBrowserFeedOptions): IBrowserFeed {
  const base = (options.baseUrl ?? "").replace(/\/$/u, "");
  const view = `${base}${BROWSER_VIEW_PATH}/${encodeURIComponent(options.viewId)}`;
  const params = new URLSearchParams({
    ...(options.sessionId ? { sessionId: options.sessionId } : {}),
  }).toString();
  const query = params ? `?${params}` : "";
  /** Stops following the item. */
  let stop: (() => void) | undefined;
  let closed = false;
  let losing = false;
  let opened = false;
  let handlers: IBrowserFeedHandlers | undefined;

  const leave = (): void => {
    stop?.();
    stop = undefined;
  };

  const open = (next: IBrowserFeedHandlers): void => {
    if (closed || opened) return;
    opened = true;
    next.onOpen();
  };

  const emitClose = (code: number, reason?: string): void => {
    if (closed) return;
    closed = true;
    leave();
    handlers?.onClose?.(code, reason);
  };

  const handlePiece = (piece: unknown, next: IBrowserFeedHandlers): void => {
    if (piece === null || typeof piece !== "object") return;
    const record = piece as Record<string, unknown>;
    if (record["t"] === "close") {
      const numeric = typeof record["code"] === "number" ? (record["code"] as number) : undefined;
      const mapped =
        numeric ??
        closeCodeForServerCode(String(record["reason"] ?? record["code"] ?? "")) ??
        1006;
      const reason =
        typeof record["reason"] === "string"
          ? record["reason"]
          : typeof record["message"] === "string"
            ? record["message"]
            : undefined;
      emitClose(mapped, reason);
      return;
    }
    open(next);
    next.onEvent(piece as BrowserServerEvent);
    if (record["t"] === "error" && typeof record["code"] === "string") {
      const mapped = closeCodeForServerCode(record["code"]);
      if (mapped !== undefined) {
        const reason = typeof record["message"] === "string" ? record["message"] : undefined;
        emitClose(mapped, reason);
      }
    }
  };

  const lost = (): void => {
    if (closed || losing) return;
    losing = true;
    leave();
    const controller = new AbortController();
    let settled = false;
    const timer = setTimeout(() => {
      controller.abort();
      if (settled) return;
      settled = true;
      emitClose(1006);
    }, BROWSER_STATUS_TIMEOUT_MS);
    const finish = (code: number): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      emitClose(code);
    };
    void fetch(`${base}${BROWSER_CHROME_STATUS_PATH}`, {
      headers: authorization(options.token),
      signal: controller.signal,
    })
      .then((response) => {
        const mapped = closeCodeForHttpStatus(response.status);
        finish(
          mapped === BROWSER_UNAUTHORIZED_CODE || mapped === BROWSER_BACKEND_UNAVAILABLE_CODE ? mapped : 1006
        );
      })
      .catch(() => finish(1006));
  };

  return {
    open(next: IBrowserFeedHandlers): void {
      leave();
      handlers = next;
      closed = false;
      losing = false;
      opened = false;
      // PERSISTENT-CONNECTION: the updates entry item of one browser view, through its own connection of the plugin, until the panel closes.
      stop = observeSourceItem(
        options.updates,
        BROWSER_VIEW_UPDATES,
        browserViewId(options.viewId, options.sessionId ?? null),
        {
          onOpen: () => {
            if (!closed) open(next);
          },
          onRestart: () => {
            if (!closed) emitClose(1012);
          },
          onPiece: (piece) => {
            if (!closed) handlePiece(piece, next);
          },
          onLost: lost,
        }
      );
    },
    send(command: BrowserClientCommand): void {
      if (closed || typeof fetch === "undefined") return;
      const headers = { "content-type": "application/json", ...authorization(options.token) };
      void fetch(`${view}/${encodeURIComponent(command.t)}${query}`, {
        method: "POST",
        headers,
        body: JSON.stringify(command),
      }).catch(() => undefined);
    },
    close(): void {
      closed = true;
      leave();
    },
  };
}

/**
 * @description End the browser of a session and forget its tabs.
 * @param {string} baseUrl - harness server base URL.
 * @param {string} sessionId - harness session id.
 * @param {string} [token] - bearer token.
 * @returns {Promise<void>} resolves also when the request fails: the tab limit ends it later.
 * @function endSessionBrowser
 */
export async function endSessionBrowser(baseUrl: string, sessionId: string, token?: string): Promise<void> {
  const url = `${baseUrl.replace(/\/$/u, "")}${BROWSER_SESSIONS_PATH}/${encodeURIComponent(sessionId)}`;
  await fetch(url, { method: "DELETE", headers: authorization(token) }).catch(() => undefined);
}

/**
 * @description Whether the server holds browser tabs for a session; asking never starts a browser.
 * @param {string} baseUrl - harness server base URL.
 * @param {string} sessionId - harness session id.
 * @param {string} [token] - bearer token.
 * @returns {Promise<boolean>} `true` when there is at least one tab, live or stopped.
 * @throws when the server cannot be reached.
 * @function hasSessionBrowser
 */
export async function hasSessionBrowser(baseUrl: string, sessionId: string, token?: string): Promise<boolean> {
  const url = `${baseUrl.replace(/\/$/u, "")}${BROWSER_SESSIONS_PATH}/${encodeURIComponent(sessionId)}/tabs`;
  const response = await fetch(url, { headers: authorization(token) });
  if (!response.ok) return false;
  const body = (await response.json()) as { tabs?: unknown[] };
  return !!body.tabs?.length;
}
