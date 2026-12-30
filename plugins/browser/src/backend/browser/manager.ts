/**
 * @module harness-browser/backend/browser/manager
 * @description Chromium lifecycle, tab state and action order of one browser.
 * @summary Browser processes, protocol sessions and active tabs are external resources that every
 * failure and shutdown path must release.
 */
import { randomUUID } from "node:crypto";
import { CDPClient } from "../cdp/client.js";
import { DomService } from "../dom/service.js";
import type { IBrowserDriver, ICdpSession, IDriverBrowser, IDriverPage } from "./driver.js";
import { headedIdentity } from "./identity.js";
import { cdpWindowIo, fitWindow } from "./window-fit.js";

/** What a headless window adds to its page on Linux and macOS; the fit loop corrects other platforms. */
const HEADLESS_WINDOW_FRAME_HEIGHT = 143;
// A shutdown takes 5 s at most: the pages first, then the process, which is killed when it does not end.
const TAB_CLEANUP_MS = 2000;
const BROWSER_CLOSE_MS = 3000;

/**
 * Session-scoped Chromium lifecycle manager.
 *
 * Each Session owns one manager, browser, tab map, and serialized action queue.
 * Lazy startup launches Chromium and registers newly opened pages through one
 * deduplicated TabState path. syncActiveTab drops pages that were closed and repairs
 * the active tab; a tab selected by hand in the window is not detected. Cleanup releases each tab's
 * DOM and CDP resources before closing the owned browser.
 */

/** One open tab with its protocol session and its page snapshots. */
export interface TabState {
  id: string;
  page: IDriverPage;
  cdpSession: ICdpSession;
  cdpClient: CDPClient;
  domService: DomService;
  lastDomId?: string;
  contextDeltas?: number;
  visitId?: string;
  /** Id of the stored tab; the same across restarts. */
  recordId: string;
  openedAt: number;
  usedAt: number;
  selectedAt: number;
  /** Address and title of a tab brought back, kept until a page of the web loads in it. */
  pending?: { url: string; title: string };
}

/** What makes a reopened tab the same stored tab. */
export type ITabIdentity = Pick<TabState, "recordId" | "openedAt" | "usedAt" | "selectedAt">;

/** A tab brought back from an earlier run. */
export interface IRestoredTab {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly openedAt: number;
  readonly usedAt: number;
  readonly selectedAt: number;
}

/** Launch settings of one manager. */
export interface IBrowserLaunchConfig {
  /** Finds the executable at the moment the browser starts. */
  executablePath: () => Promise<string>;
  headless: boolean;
  noSandbox: boolean;
  viewport: { width: number; height: number };
  maxContextDeltas: number;
  denyDownloads?: boolean;
  /** Closes the windows the pages open, before they load anything. */
  blockPopups?: boolean;
  /** Called when the executable does not start, so that the caller stops trusting it. */
  onLaunchFailed?: () => void;
}

/**
 * @description The browser of one agent session, or the one shared by the owned views.
 * @summary It starts on the first tab. Actions that change a page run one at a time.
 * @class BrowserManager
 */
export class BrowserManager {
  runtimeId = randomUUID();
  private browser: IDriverBrowser | null = null;
  private tabs = new Map<string, TabState>();
  private pageRegistrations = new WeakMap<IDriverPage, Promise<TabState>>();
  private activeTabId: string | null = null;
  private tabCounter = 0;
  private pending = 0;
  private chain: Promise<void> = Promise.resolve();
  private cleanupPromise: Promise<void> | undefined;
  private guideShown = false;
  private launching: Promise<IDriverBrowser> | undefined;
  private readonly changeListeners = new Set<() => void>();
  private checkAddress: (url: string) => Promise<string> = async (url) => url;
  private loading: Promise<unknown> = Promise.resolve();
  /** Identity of the tab being opened. */
  private incoming: ITabIdentity | undefined;
  /** The owner of the browser, told of every change; not one of the viewers of {@link onChange}. */
  changed: (() => void) | undefined;

  constructor(
    private readonly launchConfig: IBrowserLaunchConfig,
    private readonly driver: IBrowserDriver
  ) {}

  /** Subscribe to tab-set and active-tab changes (the sidebar's live view of this browser); returns the unsubscribe. */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  private emitChange(): void {
    this.changed?.();
    for (const listener of [...this.changeListeners]) {
      try {
        listener();
      } catch {
        /* a viewer's failure must not break the browser */
      }
    }
  }

  /** Bound delta chains with periodic complete observations. */
  get maxContextDeltas(): number {
    return this.launchConfig.maxContextDeltas;
  }

  /** URL changes only: same-URL DOM edits still require an explicit observation. */
  detectStateChanges(): Array<{ tabId: string; lastUrl: string; currentUrl: string }> {
    const changes = [];
    for (const tab of this.tabs.values()) {
      if (tab.page.isClosed() || !tab.lastDomId) continue;
      const lastUrl = tab.domService.getCachedUrl(tab.lastDomId);
      const currentUrl = tab.page.url();
      if (lastUrl && lastUrl !== currentUrl) changes.push({ tabId: tab.id, lastUrl, currentUrl });
    }
    return changes;
  }

  /** Return true once per session so the browser usage guide is not repeated on every start. */
  consumeGuide(): boolean {
    if (this.guideShown) return false;
    this.guideShown = true;
    return true;
  }

  /** Starts the browser on the first use; concurrent callers share one launch. */
  private async ensureBrowser(): Promise<IDriverBrowser> {
    if (this.cleanupPromise) throw new Error("Browser is closing");
    if (this.browser?.connected === false) this.reset();
    if (this.browser) return this.browser;
    this.launching ??= this.launch().finally(() => {
      this.launching = undefined;
    });
    return this.launching;
  }

  private async launch(): Promise<IDriverBrowser> {
    const { headless, noSandbox, viewport, denyDownloads, blockPopups } = this.launchConfig;
    const executablePath = await this.launchConfig.executablePath();
    // The owner left while the executable was looked for.
    if (this.cleanupPromise) throw new Error("Browser is closing");
    const args = ["--disable-blink-features=AutomationControlled"];
    // A headless page takes its size from its window, which the viewer fits to its panel.
    if (headless) args.push(`--window-size=${viewport.width},${viewport.height + HEADLESS_WINDOW_FRAME_HEIGHT}`);
    if (noSandbox) args.unshift("--no-sandbox", "--disable-setuid-sandbox");
    const browser = await this.driver
      .launch({
        executablePath,
        headless,
        args,
        pipe: true,
        viewport: headless ? null : viewport,
        ...(headless ? { identity: (reported: string) => headedIdentity(reported) } : {}),
        ...(denyDownloads === true ? { denyDownloads } : {}),
        ...(blockPopups === true ? { blockPopups } : {}),
      })
      .catch((error: unknown) => {
        this.launchConfig.onLaunchFailed?.();
        throw error;
      });
    this.browser = browser;
    browser.onPage((page) => void this.adoptPage(page));
    return browser;
  }

  /** A page opened by another page becomes the active tab, as it does on screen. */
  private async adoptPage(page: IDriverPage): Promise<void> {
    try {
      this.activeTabId = (await this.registerPage(page)).id;
      this.emitChange();
    } catch {
      // The page or the browser is already gone.
    }
  }

  /**
   * Page is for registration, etc.: the event listening and newTab create only one CDPSession/CDPClient/DomService even if it arrives simultaneously.
   */
  private registerPage(page: IDriverPage): Promise<TabState> {
    for (const tab of this.tabs.values()) {
      if (tab.page === page) return Promise.resolve(tab);
    }
    const pending = this.pageRegistrations.get(page);
    if (pending) return pending;

    const identity = this.incoming;
    this.incoming = undefined;
    const registration = (async () => {
      // await Boundary is re-checked to overlay the very short competitive window where the other route is just registered.
      for (const tab of this.tabs.values()) {
        if (tab.page === page) return tab;
      }
      const id = `tab${this.tabCounter++}`;
      const cdpSession = await page.createCDPSession();
      if (this.cleanupPromise) {
        await cdpSession.detach().catch(() => undefined);
        await page.close().catch(() => undefined);
        throw new Error("Browser is closing");
      }
      const cdpClient = new CDPClient(cdpSession);
      const domService = new DomService(page, cdpClient);
      const now = Date.now();
      const stored = { recordId: randomUUID(), openedAt: now, usedAt: now, selectedAt: now };
      const known = { ...stored, ...identity };
      const tab: TabState = { id, page, cdpSession, cdpClient, domService, visitId: randomUUID(), ...known };
      page.on("framenavigated", (frame) => {
        if (frame !== page.mainFrame()) return;
        tab.visitId = randomUUID();
        tab.usedAt = Date.now();
        // An error page keeps the address the tab came back with.
        if (/^https?:/.test(page.url())) delete tab.pending;
        this.emitChange();
      });
      // The title is known once the page is there.
      const changed = (): void => this.emitChange();
      page.on("domcontentloaded", changed);
      page.on("close", () => {
        page.off("domcontentloaded", changed);
        this.emitChange();
      });
      this.tabs.set(id, tab);
      this.emitChange();
      return tab;
    })();
    this.pageRegistrations.set(page, registration);
    return registration;
  }

  /**
   * Create and register a tab in this order: Page -> CDP session -> CDPClient -> DomService.
   * When a URL is provided, navigate to it and wait for DOMContentLoaded.
   * A reopened tab keeps the identity it had.
   */
  async newTab(url?: string, identity?: ITabIdentity): Promise<TabState> {
    const browser = await this.ensureBrowser();
    if (this.cleanupPromise) throw new Error("Browser is closing");
    this.incoming = identity;
    const page = await browser.newPage();
    if (this.cleanupPromise) {
      await page.close().catch(() => undefined);
      throw new Error("Browser is closing");
    }
    const tab = await this.registerPage(page);
    this.activeTabId = tab.id;
    if (this.launchConfig.headless) {
      // A fresh window is not the configured viewport yet: measure and resize it.
      const { width, height } = this.launchConfig.viewport;
      await fitWindow(
        { w: width, h: height },
        cdpWindowIo((method, params) => tab.cdpSession.send(method, params))
      ).catch(() => undefined);
      if (this.cleanupPromise) throw new Error("Browser is closing");
    }
    this.emitChange();

    if (url) {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      if (this.cleanupPromise) throw new Error("Browser is closing");
    }

    return tab;
  }

  async switchTab(tabId: string): Promise<TabState> {
    const tab = this.tabs.get(tabId);
    if (!tab) throw new Error(`Tab ${tabId} not found`);
    this.activeTabId = tabId;
    tab.selectedAt = Date.now();
    this.load(tab);
    await tab.page.bringToFront();
    this.emitChange();
    return tab;
  }

  /**
   * @description Bring back the tabs of an earlier run without loading them.
   * @summary Only the selected one loads, at once; each other one when it is selected.
   * @param {IRestoredTab[]} stored - tabs in the order they were opened.
   * @param {Function} check - the navigation rules of a typed address.
   */
  async restoreTabs(stored: readonly IRestoredTab[], check: (url: string) => Promise<string>): Promise<void> {
    this.checkAddress = check;
    let selected: TabState | undefined;
    for (const { id, url, title, openedAt, usedAt, selectedAt } of stored) {
      const tab = await this.newTab(undefined, { recordId: id, openedAt, usedAt, selectedAt });
      if (url !== "") tab.pending = { url, title };
      if (selected === undefined || selectedAt >= selected.selectedAt) selected = tab;
    }
    if (selected === undefined) return;
    const { selectedAt } = selected;
    await this.switchTab(selected.id);
    selected.selectedAt = selectedAt;
  }

  /** Marks the selected tab as used now. */
  touch(): void {
    const tab = this.activeTabId === null ? undefined : this.tabs.get(this.activeTabId);
    if (tab !== undefined) tab.usedAt = Date.now();
  }

  /** Resolves when the last tab brought back has loaded or failed to. */
  async loaded(): Promise<void> {
    await this.loading;
  }

  private load(tab: TabState): void {
    const { pending } = tab;
    if (pending === undefined) return;
    this.loading = this.checkAddress(pending.url)
      .then((url) => tab.page.goto(url, { waitUntil: "domcontentloaded" }))
      // A refused or dead address leaves the page blank and the tab stopped; selecting it tries again.
      .catch(() => undefined);
  }

  async closeTab(tabId: string): Promise<void> {
    const tab = this.tabs.get(tabId);
    if (!tab) return;

    await tab.domService.destroySettle();
    await tab.cdpClient.cleanup();
    await tab.page.close();
    this.tabs.delete(tabId);

    if (this.activeTabId === tabId) {
      const remaining = [...this.tabs.keys()];
      if (remaining.length > 0) {
        await this.switchTab(remaining[remaining.length - 1]);
      } else {
        this.activeTabId = null;
      }
    }
    this.emitChange();
  }

  /**
   * Drops the closed tabs and repairs the active one. The driver keeps every page visible, so the
   * tab the user selects in a visible browser window cannot be read back from the pages.
   */
  async syncActiveTab(): Promise<void> {
    for (const [tabId, tab] of this.tabs) {
      if (!tab.page.isClosed()) continue;
      await tab.domService.destroySettle().catch(() => undefined);
      await tab.cdpClient.cleanup().catch(() => undefined);
      this.tabs.delete(tabId);
      if (this.activeTabId === tabId) this.activeTabId = null;
    }
    this.activeTabId ??= [...this.tabs.keys()].at(-1) ?? null;
  }

  getActiveTab(): TabState {
    this.ensureStarted();
    if (!this.activeTabId) throw new Error("No active tab. Call browser_start first to enter browser mode.");
    const tab = this.tabs.get(this.activeTabId);
    if (!tab) throw new Error("Active tab not found");
    return tab;
  }

  getTab(tabId: string): TabState | undefined {
    return this.tabs.get(tabId);
  }

  listTabs(): { id: string; title: string; url: string; isActive: boolean }[] {
    return [...this.tabs.values()]
      .filter((tab) => !tab.page.isClosed())
      .map((tab) => ({
        id: tab.id,
        title: tab.pending?.title ?? tab.page.url(),
        url: tab.pending?.url ?? tab.page.url(),
        isActive: tab.id === this.activeTabId,
      }));
  }

  hasActiveTab(): boolean {
    return this.activeTabId !== null && this.tabs.has(this.activeTabId);
  }

  isStarted(): boolean {
    return this.browser !== null && this.browser.connected;
  }

  /**
   * Browser-action guard. Tool calls must pass ensureStarted before executing:
   * - If the browser has not started, fail with an instruction to start it first.
   * - Disconnected: First reset cleanup, then re-enter browser mode.
   */
  ensureStarted(): void {
    if (!this.browser) throw new Error("Browser not started. Call browser_start first to enter browser mode.");
    if (!this.browser.connected) {
      this.reset();
      throw new Error("Browser was closed. Call browser_start again to re-enter browser mode.");
    }
  }

  private reset(): void {
    this.runtimeId = randomUUID();
    this.tabs.clear();
    this.pageRegistrations = new WeakMap();
    this.activeTabId = null;
    this.browser = null;
  }

  /**
   * Serialized browser side effects. The side distribution tool can still line up, but only the tailing tool can generate DOM by isLast() ,
   * The preceding tool returns the position of "delayed extraction", thus avoiding multiple actions based on the same old snapshot repeated extraction and contamination of the context.
   */
  /**
   * Serialize browser actions on a promise chain so concurrent operations cannot corrupt
   * tab or DOM state. The next action starts only after the current one finishes.
   */
  async enqueue<T>(fn: (isLast: () => boolean) => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) {
      const error = new Error("Browser tool execution was aborted");
      error.name = "AbortError";
      throw error;
    }
    this.pending++;
    const prev = this.chain;
    let resolve!: () => void;
    this.chain = new Promise<void>((r) => {
      resolve = r;
    });
    let entered = false;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      this.pending--;
      resolve();
    };
    let onAbort: (() => void) | undefined;
    try {
      if (signal) {
        const aborted = new Promise<never>((_, reject) => {
          onAbort = () => {
            const error = new Error("Browser tool execution was aborted");
            error.name = "AbortError";
            reject(error);
          };
          signal.addEventListener("abort", onAbort, { once: true });
        });
        await Promise.race([prev, aborted]);
      } else {
        await prev;
      }
      entered = true;
      if (onAbort) signal?.removeEventListener("abort", onAbort);
      if (signal?.aborted) {
        const error = new Error("Browser tool execution was aborted");
        error.name = "AbortError";
        throw error;
      }
      return await fn(() => this.pending === 1);
    } catch (error) {
      if (!entered) {
        if (onAbort) signal?.removeEventListener("abort", onAbort);
        // The caller received AbortError immediately, but the queue gate was to be released after completion of the pre-order to prevent follow-up tasks from crossing the side effects that were still under way.
        void prev.then(release, release);
      }
      throw error;
    } finally {
      if (entered) release();
    }
  }

  /**
   * Dispose each tab's DOM/CDP resources and close the browser. BrowserRuntime
   * removes the Session entry after this promise settles.
   */
  cleanup(): Promise<void> {
    if (!this.cleanupPromise) this.cleanupPromise = this.cleanupInternal();
    return this.cleanupPromise;
  }

  private async cleanupInternal(): Promise<void> {
    // A browser that is still starting is closed as soon as it is up.
    await this.launching?.catch(() => undefined);
    const tabs = [...this.tabs.values()];
    const browser = this.browser;
    const errors: unknown[] = [];
    const withTimeout = async (label: string, operation: Promise<unknown>, milliseconds: number): Promise<void> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          operation,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`${label} timed out after ${milliseconds}ms`)), milliseconds);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };
    try {
      // The failure or suspension of a single resource does not prevent the remaining tabs and Chrome from closing.
      const results = await Promise.allSettled(
        tabs.flatMap((tab) => [
          withTimeout(`DomService cleanup for ${tab.id}`, tab.domService.destroySettle(), TAB_CLEANUP_MS),
          withTimeout(`CDP cleanup for ${tab.id}`, tab.cdpClient.cleanup(), TAB_CLEANUP_MS),
        ])
      );
      errors.push(...results.flatMap((result) => (result.status === "rejected" ? [result.reason] : [])));
      if (browser) {
        await withTimeout("Browser close", browser.close(), BROWSER_CLOSE_MS).catch((error) => {
          errors.push(error);
          // If graceful close times out, terminate the Chromium process launched by this
          // manager so cleanup cannot hang indefinitely.
          browser.kill();
        });
      }
    } finally {
      this.tabs.clear();
      this.pageRegistrations = new WeakMap();
      this.activeTabId = null;
      this.browser = null;
      this.guideShown = false;
      this.emitChange();
    }
    if (errors.length > 0) throw new AggregateError(errors, "Failed to clean up browser resources");
  }
}
