/**
 * @module harness-browser/shared/view-source
 * @description Carrier seam of the browser view: what the HTTP transport needs from a browser.
 * @summary The controller and the updates source depend on {@link IBrowserViewSource} only. The
 * Chromium screencast registry implements it today; a native webview carrier can implement the
 * same contract later without touching the transport.
 * @summary The item of a view is its JSON `[viewId, sessionId]`, with `sessionId` `null` when the
 * view is not associated with a session; {@link browserViewId} writes it and
 * {@link parseBrowserViewId} reads it.
 */
import type {
  BrowserClientCommand,
  BrowserServerEvent,
  IBrowserCloseEvent,
  IBrowserOpenCommand,
} from "./protocol.js";

/** Update item id of one browser view: `[viewId, sessionId]`, `null` for no session. */
export function browserViewId(viewId: string, sessionId?: string | null): string {
  return JSON.stringify([viewId, sessionId ?? null]);
}

/**
 * @description Reads an item of one browser view
 * @param {string} id - text written by {@link browserViewId}.
 * @returns {{ viewId: string, sessionId?: string } | undefined} the view and its session, or nothing
 * for any other text.
 * @function parseBrowserViewId
 * @memberOf module:harness-browser/shared/view-source
 */
export function parseBrowserViewId(
  id: string
): { viewId: string; sessionId?: string } | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(id);
  } catch {
    return undefined;
  }
  if (!Array.isArray(raw) || raw.length !== 2) return undefined;
  const [viewId, sessionId] = raw as unknown[];
  if (typeof viewId !== "string" || viewId.length === 0) return undefined;
  if (sessionId !== null && typeof sessionId !== "string") return undefined;
  return {
    viewId,
    ...(typeof sessionId === "string" && sessionId.length > 0 ? { sessionId } : {}),
  };
}

/** Receiver of the events of one view. */
export interface IBrowserViewSink {
  /**
   * Sends one event to the viewer.
   * @returns {boolean} false when the viewer is not keeping up and frames should wait for a drain.
   */
  send(event: BrowserServerEvent): boolean;
  /** Ends the stream; the event carries the close code and reason. */
  close(event: IBrowserCloseEvent): void;
  /**
   * Calls the listener whenever the viewer can take more data again.
   * @returns {Function} disposer that removes the listener.
   */
  onDrain?(listener: () => void): () => void;
}

/** Facts about the viewer that only the transport knows. */
export interface IBrowserViewAttachOptions {
  /** Harness session the view is associated with. */
  readonly sessionId?: string;
}

/** Summary of one live view. */
export interface IBrowserViewSnapshot {
  readonly viewId: string;
  readonly mode: "pending" | "owned" | "shared";
  readonly attached: boolean;
  readonly sessionId?: string;
}

/** Source of browser views addressed by view id. */
export interface IBrowserViewSource {
  /** Binds a viewer to a view id, replacing the previous viewer of that id. */
  attach(viewId: string, sink: IBrowserViewSink, options?: IBrowserViewAttachOptions, ...args: unknown[]): void;
  /** Releases the viewer. With a sink, only when it is still the one attached. */
  detach(viewId: string, sink?: IBrowserViewSink, ...args: unknown[]): void;
  /**
   * Keeps the local port of the harness the request of a command reached, before the command is
   * looked at; a command with no port stores nothing, and then every loopback address counts as
   * the harness.
   */
  setHarnessPort(viewId: string, harnessPort?: number, ...args: unknown[]): void;
  /** Opens the view at a URL with the measured panel size. */
  open(viewId: string, command: IBrowserOpenCommand, ...args: unknown[]): Promise<void>;
  /** Runs one panel command on the view. */
  command(viewId: string, command: BrowserClientCommand, ...args: unknown[]): Promise<void>;
  /** Ends the view and releases what it owns. */
  close(viewId: string, ...args: unknown[]): Promise<void>;
  /** Lists the live views. */
  snapshot(...args: unknown[]): readonly IBrowserViewSnapshot[];
}
