/**
 * @module harness-browser/backend/browser/driver
 * @description Structural seam between the browser backend and the library that drives Chromium.
 * @summary The manager, the DOM pipeline and the view registry see only these faces, so tests
 * inject a fake browser and no other module imports the driver library.
 */

/** Event handler of a page or a protocol session. */
export type DriverHandler = (payload: any) => void;

/** One Chrome DevTools Protocol session. */
export interface ICdpSession {
  send(method: string, params?: Record<string, unknown>): Promise<any>;
  on(event: string, handler: DriverHandler): unknown;
  off(event: string, handler: DriverHandler): unknown;
  detach(): Promise<void>;
  /** Session of an out-of-process frame attached through `Target.attachToTarget`. */
  child?(sessionId: string): ICdpSession | undefined;
}

/** One browser page. */
export interface IDriverPage {
  url(): string;
  title(): Promise<string>;
  goto(url: string, options?: { waitUntil?: "domcontentloaded" }): Promise<unknown>;
  goBack(): Promise<unknown>;
  goForward(): Promise<unknown>;
  reload(options?: { waitUntil?: "domcontentloaded" }): Promise<unknown>;
  /** Resolves on the next navigation, or rejects on timeout. */
  waitForNavigation(options: { timeout: number }): Promise<unknown>;
  /** Identity of the main frame, as `framenavigated` reports it. */
  mainFrame(): unknown;
  isClosed(): boolean;
  bringToFront(): Promise<void>;
  close(): Promise<void>;
  /** Runs a self-contained function in the page with JSON arguments. */
  evaluate<T>(fn: (...args: any[]) => T, ...args: unknown[]): Promise<Awaited<T>>;
  /** Opens a protocol session of its own on this page. */
  createCDPSession(): Promise<ICdpSession>;
  on(event: DriverPageEvent, handler: DriverHandler): unknown;
  off(event: DriverPageEvent, handler: DriverHandler): unknown;
  readonly keyboard: {
    down(key: string): Promise<void>;
    up(key: string): Promise<void>;
    press(key: string): Promise<void>;
    type(text: string): Promise<void>;
  };
}

/** Page events the backend listens to. */
export type DriverPageEvent = "framenavigated" | "domcontentloaded" | "load" | "close" | "popup";

/** One running browser. */
export interface IDriverBrowser {
  /** Whether the browser process still answers. */
  readonly connected: boolean;
  /** Version reported by the browser, for example `158.0.8127.18`. */
  readonly version: string;
  newPage(): Promise<IDriverPage>;
  /** Called for every page, the ones opened by other pages included. */
  onPage(handler: (page: IDriverPage) => void): void;
  close(): Promise<void>;
  /** Ends the process without waiting for it. */
  kill(): void;
}

/** What a page shows about the browser and the user. */
export interface IPresentedIdentity {
  readonly userAgent: string;
  readonly locale: string;
}

/** Options of {@link IBrowserDriver.launch}. */
export interface IBrowserLaunchOptions {
  readonly executablePath: string;
  readonly headless: boolean;
  readonly args: readonly string[];
  /** The protocol runs over stdio pipes: no debugging port listens. */
  readonly pipe: true;
  /** Emulated viewport, or null when the page takes the size of its window. */
  readonly viewport: { readonly width: number; readonly height: number } | null;
  /** Identity for every page from its first request, computed from the reported user agent. */
  readonly identity?: (reported: string) => IPresentedIdentity;
  readonly denyDownloads?: boolean;
  /** Closes every window a page opens before its first request; `newPage` still works. */
  readonly blockPopups?: boolean;
  /** Longest time to wait for the browser to start, in ms. */
  readonly timeoutMs?: number;
  /** Complete environment of the browser process, when the caller has one. */
  readonly env?: NodeJS.ProcessEnv;
}

/** Library that starts Chromium. */
export interface IBrowserDriver {
  launch(options: IBrowserLaunchOptions): Promise<IDriverBrowser>;
}
