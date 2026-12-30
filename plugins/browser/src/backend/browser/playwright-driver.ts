/**
 * @module harness-browser/backend/browser/playwright-driver
 * @description {@link IBrowserDriver} over `playwright-core`.
 */
import type { Browser, BrowserContext, CDPSession, Page } from "playwright-core";
import { BrowserError } from "../../shared/errors.js";
import type {
  DriverHandler,
  DriverPageEvent,
  IBrowserDriver,
  IBrowserLaunchOptions,
  ICdpSession,
  IDriverBrowser,
  IDriverPage,
} from "./driver.js";

/** Commands that act on the default browser context unless they name one. */
const CONTEXT_COMMANDS = new Set(["Browser.setPermission", "Browser.setDownloadBehavior"]);

/**
 * @description Protocol session of a page.
 * @summary Playwright keeps pages in a context of its own and does not expose child sessions, so
 * this wrapper adds the context id to context commands and serves `Target.attachToTarget` with the
 * session Playwright opens on the matching frame.
 * @param {CDPSession} session - Playwright protocol session of the page.
 * @param {Page} page - Playwright page the session belongs to.
 * @class PlaywrightSession
 */
export class PlaywrightSession implements ICdpSession {
  private readonly children = new Map<string, CDPSession>();
  private readonly unclaimed = new Map<string, CDPSession>();
  private contextId: Promise<string | undefined> | undefined;
  private ended = false;

  constructor(
    private readonly session: CDPSession,
    private readonly page: Page
  ) {}

  async send(method: string, params?: Record<string, unknown>): Promise<any> {
    this.assertOpen();
    if (method === "Target.attachToTarget") return this.attachFrame(String(params?.["targetId"]));
    if (method === "Target.detachFromTarget") return this.detachFrame(String(params?.["sessionId"]));
    if (method === "Target.getTargets") await this.dropUnclaimed();
    const extra = CONTEXT_COMMANDS.has(method) ? { browserContextId: await this.browserContextId() } : {};
    this.assertOpen();
    return this.session.send(method as never, { ...extra, ...params } as never);
  }

  on(event: string, handler: DriverHandler): void {
    this.session.on(event as never, handler as never);
  }

  off(event: string, handler: DriverHandler): void {
    this.session.off(event as never, handler as never);
  }

  child(sessionId: string): ICdpSession | undefined {
    if (this.ended) return undefined;
    const child = this.children.get(sessionId);
    return child === undefined ? undefined : new PlaywrightSession(child, this.page);
  }

  async detach(): Promise<void> {
    this.ended = true;
    await this.dropUnclaimed();
    for (const id of [...this.children.keys()]) await this.detachFrame(id);
    await this.session.detach();
  }

  private assertOpen(): void {
    if (this.ended) throw new Error("The protocol session is detached");
  }

  private browserContextId(): Promise<string | undefined> {
    this.contextId ??= this.session.send("Target.getTargetInfo").then(({ targetInfo }) => targetInfo.browserContextId);
    return this.contextId;
  }

  /** The id comes from the target, so a frame keeps its element numbers between snapshots. */
  private async attachFrame(targetId: string): Promise<{ sessionId: string }> {
    this.assertOpen();
    const sessionId = `frame-${targetId}`;
    const current = this.children.get(sessionId);
    if (current !== undefined) {
      const alive = await current.send("Target.getTargetInfo").then(
        () => true,
        () => false
      );
      this.assertOpen();
      if (alive) return { sessionId };
      this.children.delete(sessionId);
    }
    if (!this.unclaimed.has(targetId)) await this.openFrameSessions();
    this.assertOpen();
    const session = this.unclaimed.get(targetId);
    if (session === undefined) throw new Error(`No frame of this page has the target ${targetId}`);
    this.unclaimed.delete(targetId);
    this.children.set(sessionId, session);
    return { sessionId };
  }

  /** Opens a session on every frame that runs in its own process; the others refuse one. */
  private async openFrameSessions(): Promise<void> {
    const frames = this.page.frames().filter((frame) => frame !== this.page.mainFrame());
    await Promise.all(
      frames.map(async (frame) => {
        if (this.ended) return;
        const session = await this.page
          .context()
          .newCDPSession(frame)
          .catch(() => undefined);
        if (session === undefined) return;
        if (this.ended) {
          await session.detach().catch(() => undefined);
          return;
        }
        const reply = await session.send("Target.getTargetInfo").catch(() => undefined);
        if (this.ended) {
          await session.detach().catch(() => undefined);
          return;
        }
        const id = reply?.targetInfo.targetId;
        if (id === undefined || this.unclaimed.has(id)) await session.detach().catch(() => undefined);
        else this.unclaimed.set(id, session);
      })
    );
  }

  private async detachFrame(sessionId: string): Promise<void> {
    const session = this.children.get(sessionId);
    this.children.delete(sessionId);
    await session?.detach().catch(() => undefined);
  }

  private async dropUnclaimed(): Promise<void> {
    const sessions = [...this.unclaimed.values()];
    this.unclaimed.clear();
    await Promise.all(sessions.map((session) => session.detach().catch(() => undefined)));
  }
}

class PlaywrightPage implements IDriverPage {
  private readonly popupHandlers = new Map<DriverHandler, (page: Page) => void>();

  constructor(
    private readonly page: Page,
    private readonly wrap: (page: Page) => IDriverPage
  ) {}

  get keyboard(): IDriverPage["keyboard"] {
    return this.page.keyboard;
  }

  url(): string {
    return this.page.url();
  }

  title(): Promise<string> {
    return this.page.title();
  }

  goto(url: string, options?: { waitUntil?: "domcontentloaded" }): Promise<unknown> {
    return this.page.goto(url, options);
  }

  goBack(): Promise<unknown> {
    return this.page.goBack();
  }

  goForward(): Promise<unknown> {
    return this.page.goForward();
  }

  reload(options?: { waitUntil?: "domcontentloaded" }): Promise<unknown> {
    return this.page.reload(options);
  }

  waitForNavigation(options: { timeout: number }): Promise<unknown> {
    return this.page.waitForEvent("domcontentloaded", options);
  }

  mainFrame(): unknown {
    return this.page.mainFrame();
  }

  isClosed(): boolean {
    return this.page.isClosed();
  }

  bringToFront(): Promise<void> {
    return this.page.bringToFront();
  }

  close(): Promise<void> {
    return this.page.close();
  }

  evaluate<T>(fn: (...args: any[]) => T, ...args: unknown[]): Promise<Awaited<T>> {
    // Playwright takes one argument only; an expression carries any number of JSON values.
    const values = args.map((arg) => JSON.stringify(arg) ?? "undefined").join(",");
    return this.page.evaluate(`(${fn.toString()})(${values})`);
  }

  async createCDPSession(): Promise<ICdpSession> {
    return new PlaywrightSession(await this.page.context().newCDPSession(this.page), this.page);
  }

  on(event: DriverPageEvent, handler: DriverHandler): void {
    if (event !== "popup") {
      this.page.on(event as "load", handler);
      return;
    }
    const listener = (popup: Page): void => handler(this.wrap(popup));
    this.popupHandlers.set(handler, listener);
    this.page.on("popup", listener);
  }

  off(event: DriverPageEvent, handler: DriverHandler): void {
    const listener = event === "popup" ? this.popupHandlers.get(handler) : handler;
    if (listener !== undefined) this.page.off(event as "load", listener as DriverHandler);
    if (event === "popup") this.popupHandlers.delete(handler);
  }
}

class PlaywrightBrowser implements IDriverBrowser {
  private readonly pages = new WeakMap<Page, IDriverPage>();
  /** Pages being created by {@link newPage}, which are not windows of another page. */
  private creating = 0;

  constructor(
    private readonly browser: Browser,
    private readonly context: BrowserContext,
    private readonly pid: number | undefined
  ) {}

  /**
   * Holds every new page before its first request: a page asked for by `newPage` is let go, a window
   * opened by another page is closed. A window the browser itself opens, such as a link clicked with
   * Ctrl, may send its first request before it is held.
   */
  async blockPopups(): Promise<void> {
    const root = await this.browser.newBrowserCDPSession();
    root.on("Target.attachedToTarget", ({ sessionId, targetInfo, waitingForDebugger }) => {
      if (!waitingForDebugger) return;
      const { targetId, openerId } = targetInfo;
      const asked = openerId === undefined && this.creating > 0;
      // Detaching from a held page lets it go.
      const answer = asked
        ? root.send("Target.detachFromTarget", { sessionId })
        : root.send("Target.closeTarget", { targetId });
      // It fails only when the page is already gone.
      answer.catch(() => undefined);
    });
    await root.send("Target.setAutoAttach", {
      autoAttach: true,
      waitForDebuggerOnStart: true,
      flatten: true,
      filter: [{ type: "page" }],
    });
  }

  get connected(): boolean {
    return this.browser.isConnected();
  }

  get version(): string {
    return this.browser.version();
  }

  async newPage(): Promise<IDriverPage> {
    this.creating += 1;
    try {
      return this.wrap(await this.context.newPage());
    } finally {
      this.creating -= 1;
    }
  }

  onPage(handler: (page: IDriverPage) => void): void {
    this.context.on("page", (page) => handler(this.wrap(page)));
  }

  close(): Promise<void> {
    return this.browser.close();
  }

  kill(): void {
    if (this.pid === undefined || !this.connected) return;
    try {
      process.kill(this.pid, "SIGKILL");
    } catch {
      // The process ended by itself.
    }
  }

  private wrap(page: Page): IDriverPage {
    let wrapped = this.pages.get(page);
    if (wrapped === undefined) {
      wrapped = new PlaywrightPage(page, (popup) => this.wrap(popup));
      this.pages.set(page, wrapped);
    }
    return wrapped;
  }
}

/**
 * @description Starts Chromium with `playwright-core`, imported on the first launch.
 * @class PlaywrightDriver
 * @category Plugins
 */
export class PlaywrightDriver implements IBrowserDriver {
  constructor(private readonly environment?: () => NodeJS.ProcessEnv) {}

  /**
   * @description Launch a browser and the context its pages share.
   * @param {IBrowserLaunchOptions} options - launch options.
   * @returns {Promise<IDriverBrowser>} the running browser.
   * @throws {Error} when the browser does not start; no process is left behind.
   */
  async launch(options: IBrowserLaunchOptions): Promise<IDriverBrowser> {
    const env = options.env ?? this.environment?.();
    if (!env) {
      throw new BrowserError(
        "the browser environment builder is not configured"
      );
    }
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({
      executablePath: options.executablePath,
      headless: options.headless,
      args: [...options.args],
      env: env as Record<string, string>,
      // Playwright turns the sandbox off unless told otherwise.
      chromiumSandbox: !options.args.includes("--no-sandbox"),
      // The harness owns the process signals; its shutdown disposes the browsers.
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
      ...(options.timeoutMs === undefined ? {} : { timeout: options.timeoutMs }),
    });
    try {
      const root = await browser.newBrowserCDPSession();
      const { userAgent } = await root.send("Browser.getVersion");
      const processes = await root.send("SystemInfo.getProcessInfo").catch(() => undefined);
      await root.detach();
      const pid = processes?.processInfo.find((entry) => entry.type === "browser")?.id;
      const context = await browser.newContext({
        viewport: options.viewport,
        acceptDownloads: options.denyDownloads !== true,
        // Pages see the settings of the host, not Playwright's test defaults.
        colorScheme: null,
        reducedMotion: null,
        forcedColors: null,
        contrast: null,
        ...options.identity?.(userAgent),
      });
      // Without a listener Playwright dismisses dialogs; the viewer answers them over the protocol.
      context.on("dialog", () => undefined);
      const started = new PlaywrightBrowser(browser, context, pid);
      if (options.blockPopups === true) await started.blockPopups();
      return started;
    } catch (error) {
      await browser.close().catch(() => undefined);
      throw error;
    }
  }
}
