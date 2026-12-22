/**
 * @module harness-browser/shared/view-source
 * @description Carrier seam of the browser view: what the HTTP transport needs from a browser.
 * @summary The controller and the SSE transport depend on {@link IBrowserViewSource} only. The
 * Chromium screencast registry implements it today; a native webview carrier can implement the
 * same contract later without touching the transport.
 */
import type {
  BrowserClientCommand,
  BrowserServerEvent,
  IBrowserCloseEvent,
  IBrowserOpenCommand,
} from "./protocol.js";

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
  /** Port of the running harness server, never reachable from a view. */
  readonly harnessPort?: number;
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
  /** Opens the view at a URL with the measured panel size. */
  open(viewId: string, command: IBrowserOpenCommand, ...args: unknown[]): Promise<void>;
  /** Runs one panel command on the view. */
  command(viewId: string, command: BrowserClientCommand, ...args: unknown[]): Promise<void>;
  /** Ends the view and releases what it owns. */
  close(viewId: string, ...args: unknown[]): Promise<void>;
  /** Lists the live views. */
  snapshot(...args: unknown[]): readonly IBrowserViewSnapshot[];
}
