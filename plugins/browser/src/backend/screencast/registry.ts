/**
 * @module harness-browser/backend/screencast/registry
 * @description Browser views by id: which page each one shows, and when it ends.
 * @summary A view of a session looks at the browser of that session's agent, opening its first tab
 * when the agent has not, and never closes it. A view without a session, or with the browser turned
 * off in the settings, owns one page of a browser started for the views.
 */
import { lookup } from "node:dns/promises";
import { BrowserError, BrowserNoChromeError, BrowserNotFoundError } from "../../shared/errors.js";
import type { BrowserClientCommand, IBrowserCloseEvent, IBrowserOpenCommand } from "../../shared/protocol.js";
import { type BrowserHostResolver, urlPolicy } from "../../shared/url-policy.js";
import type {
  IBrowserViewAttachOptions,
  IBrowserViewSink,
  IBrowserViewSnapshot,
  IBrowserViewSource,
} from "../../shared/view-source.js";
import type { IDriverPage } from "../browser/driver.js";
import type { BrowserManager } from "../browser/manager.js";
import type { BrowserRuntimeEvent, IBrowserLimitCandidate } from "../services/BrowserRuntimeService.js";
import {
  clampViewport,
  CLOSE_FAILED,
  CLOSE_GONE,
  CLOSE_NO_CHROME,
  CLOSE_RESTARTED,
  tabsEvent,
} from "./core.js";
import { SINGLE_PAGE_SCRIPT } from "./page-scripts.js";
import { PermissionStore } from "./permissions.js";
import { type IScreencastTab, ScreencastView } from "./view.js";

/** Agent browsers the views may look at. */
export interface IViewRuntime {
  /** The browser of a session, created on the first call. */
  getManager(sessionId: string): BrowserManager;
  /** Signal aborted when the session ends. */
  lifetime(sessionId: string): AbortSignal;
  peek(sessionId: string): BrowserManager | undefined;
  /** Resolves when no restart nor close of the session's browser is running. */
  settled(sessionId: string): Promise<void>;
  isRestarting(sessionId: string): boolean;
  /** Whether the session's browser is being ended on purpose. */
  isEnding(sessionId: string): boolean;
  /** Brings back the stored tabs of a session, once. */
  restore(sessionId: string, check: (url: string) => Promise<string>): Promise<void>;
  /** Applies the tab limit. */
  trim(): Promise<void>;
  isBusy(sessionId: string): boolean;
  subscribe(listener: (event: BrowserRuntimeEvent) => void): () => void;
}

/** Collaborators of the registry. */
export interface IScreencastRegistryOptions {
  readonly runtime: IViewRuntime;
  /** Fails with {@link BrowserNoChromeError} when there is no browser to launch. */
  readonly requireChrome: () => Promise<unknown>;
  /** Creates the browser of the owned views: headless, with downloads denied. */
  readonly createManager: () => BrowserManager;
  /** Whether the agent browsers are on; the settings turn them off. */
  readonly enabled: () => boolean;
  /** Whether the agent browsers are headless. */
  readonly headless: () => boolean;
  /** Loopback addresses the server allows. */
  readonly allowedLoopback: string;
  readonly graceMs: number;
  readonly resolveHost?: BrowserHostResolver;
  readonly log?: (message: string) => void;
}

interface IEntry {
  readonly viewId: string;
  readonly view: ScreencastView;
  mode: "pending" | "owned" | "shared";
  sessionId?: string;
  harnessPort?: number;
  allowedLoopback: string;
  /** Listeners on the agent's browser. */
  readonly offs: (() => void)[];
  grace?: ReturnType<typeof setTimeout>;
  /** Order in which the views lost their viewer; the smallest one waits longest. */
  detached: number;
  readonly openedAt: number;
  /** When the person last attached to it or sent it a command. */
  usedAt: number;
  /** The open being applied. */
  opening?: Promise<void>;
  /** Tab changes are followed one at a time. */
  following: Promise<void>;
  lastTabs: string;
  ended: boolean;
}

const resolveHost: BrowserHostResolver = async (hostname) =>
  (await lookup(hostname, { all: true })).map((entry) => entry.address);
const quiet = (): undefined => undefined;

/**
 * @description The Chromium source of browser views.
 * @param {IScreencastRegistryOptions} options - collaborators.
 * @class ScreencastRegistry
 */
export class ScreencastRegistry implements IBrowserViewSource {
  private readonly entries = new Map<string, IEntry>();
  /** Decisions of each agent browser, by session. */
  private readonly sessionPermissions = new Map<string, PermissionStore>();
  private ownedPermissions = new PermissionStore();
  private manager: BrowserManager | undefined;
  private detaches = 0;
  private readonly unsubscribe: () => void;

  constructor(private readonly options: IScreencastRegistryOptions) {
    this.unsubscribe = options.runtime.subscribe((event) => this.onRuntimeEvent(event));
  }

  attach(viewId: string, sink: IBrowserViewSink, options: IBrowserViewAttachOptions = {}): void {
    let entry = this.entries.get(viewId);
    if (entry === undefined) {
      entry = this.createEntry(viewId);
      this.entries.set(viewId, entry);
    }
    clearTimeout(entry.grace);
    entry.sessionId = options.sessionId;
    entry.usedAt = Date.now();
    entry.view.setSink(sink);
  }

  setHarnessPort(viewId: string, harnessPort?: number): void {
    const entry = this.entries.get(viewId);
    if (entry === undefined) return;
    entry.harnessPort = harnessPort;
  }

  detach(viewId: string, sink?: IBrowserViewSink): void {
    const entry = this.entries.get(viewId);
    if (entry === undefined || (sink !== undefined && entry.view.sink !== sink)) return;
    entry.view.setSink(undefined);
    if (entry.mode !== "owned") {
      void this.end(entry);
      return;
    }
    clearTimeout(entry.grace);
    this.detaches += 1;
    entry.detached = this.detaches;
    entry.grace = setTimeout(() => void this.end(entry), this.options.graceMs);
  }

  async open(viewId: string, command: IBrowserOpenCommand): Promise<void> {
    const entry = this.require(viewId);
    const previous = entry.opening;
    const opening = (async () => {
      await previous?.catch(quiet);
      if (entry.ended) return;
      entry.allowedLoopback = command.allowedLoopback ?? "";
      entry.view.viewport = clampViewport(command);
      await this.show(entry, command.url);
    })();
    entry.opening = opening;
    try {
      await opening;
    } finally {
      if (entry.opening === opening) entry.opening = undefined;
    }
  }

  async command(viewId: string, command: BrowserClientCommand): Promise<void> {
    if (command.t === "open") return this.open(viewId, command);
    const entry = this.require(viewId);
    entry.usedAt = Date.now();
    // A command sent right after the open is for the page that is still opening.
    await entry.opening?.catch(quiet);
    if (command.t === "tab-select" || command.t === "tab-new" || command.t === "tab-close") {
      await this.tabCommand(entry, command).catch(() => this.options.log?.(`The "${command.t}" command failed`));
      return;
    }
    if (entry.mode === "shared") this.options.runtime.peek(entry.sessionId ?? "")?.touch();
    await entry.view.run(command);
  }

  async close(viewId: string): Promise<void> {
    const entry = this.entries.get(viewId);
    if (entry !== undefined) await this.end(entry);
  }

  snapshot(): readonly IBrowserViewSnapshot[] {
    return [...this.entries.values()].map(({ viewId, mode, view, sessionId }) => ({
      viewId,
      mode,
      attached: view.sink !== undefined,
      ...(sessionId === undefined ? {} : { sessionId }),
    }));
  }

  /** Whether a viewer looks at the browser of a session. */
  isViewing(sessionId: string): boolean {
    return [...this.entries.values()].some((entry) => entry.sessionId === sessionId && entry.view.sink !== undefined);
  }

  /** The owned pages, for the tab limit; one with a viewer is in use. */
  limitCandidates(): IBrowserLimitCandidate[] {
    return [...this.entries.values()]
      .filter((entry) => entry.mode === "owned")
      .map((entry) => ({
        id: entry.viewId,
        openedAt: entry.openedAt,
        usedAt: entry.usedAt,
        selectedAt: entry.usedAt,
        inUse: () => entry.view.sink !== undefined,
        close: () => this.end(entry),
      }));
  }

  /** Ends every view and closes the browser of the owned ones. */
  async dispose(): Promise<void> {
    this.unsubscribe();
    const reason = { code: CLOSE_RESTARTED, reason: "browser-stopped" };
    await Promise.all([...this.entries.values()].map((entry) => this.end(entry, reason)));
    await this.releaseManager();
  }

  private createEntry(viewId: string): IEntry {
    const entry: Omit<IEntry, "view"> = {
      viewId,
      mode: "pending",
      allowedLoopback: "",
      offs: [],
      following: Promise.resolve(),
      lastTabs: "",
      detached: 0,
      openedAt: Date.now(),
      usedAt: Date.now(),
      ended: false,
    };
    const view = new ScreencastView(viewId, {
      policy: (url) =>
        urlPolicy(
          url,
          [this.options.allowedLoopback, entry.allowedLoopback].filter((list) => list.trim() !== "").join(","),
          this.options.resolveHost ?? resolveHost,
          entry.harnessPort ?? null
        ),
      permissions: () => this.permissionsOf(entry),
      log: (message) => this.options.log?.(message),
    });
    return Object.assign(entry, { view });
  }

  private permissionsOf({ mode, sessionId }: Pick<IEntry, "mode" | "sessionId">): PermissionStore {
    if (mode !== "shared" || sessionId === undefined) return this.ownedPermissions;
    let store = this.sessionPermissions.get(sessionId);
    if (store === undefined) {
      store = new PermissionStore();
      this.sessionPermissions.set(sessionId, store);
    }
    return store;
  }

  private require(viewId: string): IEntry {
    const entry = this.entries.get(viewId);
    if (entry === undefined) throw new BrowserNotFoundError("The browser view does not exist");
    return entry;
  }

  /** Chooses what the view shows: the browser of its session, else a page of its own. */
  private async show(entry: IEntry, url: string): Promise<void> {
    const { sessionId } = entry;
    try {
      if (sessionId !== undefined && this.options.enabled()) {
        await this.showAgent(entry, sessionId, url);
      } else {
        await this.showOwned(entry, url);
      }
    } catch (error) {
      // For a view that ended, nobody is there to hear why it did not open.
      if (!entry.ended) await this.failed(entry, error);
    }
  }

  /** Tells the viewer why the view could not open. Only what the command got wrong is thrown. */
  private async failed(entry: IEntry, error: unknown): Promise<void> {
    if (error instanceof BrowserNoChromeError) {
      const { info: noChrome } = error;
      const message = "No Chrome, Chromium or Edge was found on the server";
      entry.view.send({ t: "error", code: "no-chrome", message, noChrome });
      await this.end(entry, { code: CLOSE_NO_CHROME, reason: "no-chrome", noChrome });
      return;
    }
    if (error instanceof BrowserError) throw error;
    this.options.log?.(`The browser view did not start: ${String(error).split("\n")[0]}`);
    entry.view.send({ t: "error", code: "launch-failed", message: "The server browser failed to start" });
    await this.end(entry, { code: CLOSE_FAILED, reason: "launch-failed" });
  }

  // The agent's browser

  /**
   * Shows the browser of the session's agent. A person who comes first opens its first tab, so the
   * agent and the panel always see the same tabs.
   */
  private async showAgent(entry: IEntry, sessionId: string, url: string): Promise<void> {
    await this.leavePage(entry);
    await this.releaseUnusedManager();
    // Taken before any wait: a session that ends meanwhile gets no browser.
    const lifetime = this.options.runtime.lifetime(sessionId);
    const left = async (): Promise<boolean> => {
      if (lifetime.aborted) await this.onAgentGone(entry, true);
      return entry.ended;
    };
    // A browser that is restarting or closing is not the one to show.
    await this.options.runtime.settled(sessionId);
    if (await left()) return;
    await this.options.requireChrome();
    if (await left()) return;
    const agent = this.options.runtime.getManager(sessionId);
    let first = false;
    try {
      await this.options.runtime.restore(sessionId, (address) => entry.view.allow(address));
      if (await left()) return;
      // In the agent's queue, so that a tool call that is starting the browser does not get a second tab.
      if (agent.listTabs().length === 0) {
        await agent.enqueue(async () => {
          if (agent.listTabs().length > 0) return;
          await agent.newTab();
          first = true;
        });
      }
    } catch (error) {
      // The browser closed under the opening because its session ended.
      if (await left()) return;
      throw error;
    }
    if (await left()) return;
    entry.mode = "shared";
    entry.offs.push(agent.onChange(() => void this.follow(entry, agent).catch(quiet)));
    await this.follow(entry, agent);
    if (this.options.runtime.isBusy(sessionId)) entry.view.send({ t: "agent", busy: true });
    // A refused address leaves a blank page, ready for another one.
    if (first && url !== "") void entry.view.navigate(await entry.view.allow(url));
  }

  /** Shows the active tab of the agent and the list of its tabs. */
  private follow(entry: IEntry, agent: BrowserManager): Promise<void> {
    const run = entry.following.catch(quiet).then(async () => {
      if (entry.ended || entry.mode !== "shared") return;
      if (!agent.isStarted()) {
        // A restart closes the browser before it opens the next one; the runtime tells when it did.
        const id = entry.sessionId ?? "";
        const { runtime } = this.options;
        // A restart or a deliberate end is told by the runtime, with its own close code.
        if (!runtime.isRestarting(id) && !runtime.isEnding(id)) await this.onAgentGone(entry);
        return;
      }
      const tabs = agent.listTabs();
      const active = agent.getTab((tabs.find((tab) => tab.isActive) ?? tabs[0])?.id ?? "");
      if (active !== undefined && entry.view.tab?.id !== active.id) {
        await entry.view.unbind();
        // The view ended or left the agent while its page was being unbound.
        if (entry.ended || entry.mode !== "shared") return;
        await entry.view.bind(active, { shared: true, headless: this.options.headless() });
        // The view left the agent while the page was being bound; its unbind released the page.
        if (entry.ended || entry.mode !== "shared") return;
      }
      const titled = await Promise.all(
        tabs.map(async (tab) => {
          const title = await agent.getTab(tab.id)?.page.title().catch(quiet);
          return { ...tab, title: title || tab.url };
        })
      );
      if (entry.ended || entry.mode !== "shared") return;
      const event = tabsEvent(titled);
      const signature = JSON.stringify(event);
      if (signature !== entry.lastTabs) entry.view.send(event);
      entry.lastTabs = signature;
      for (const { id } of tabs) {
        const tab = agent.getTab(id);
        if (tab !== undefined && id !== entry.view.tab?.id) entry.view.watchPermissions(tab);
      }
    });
    entry.following = run;
    return run;
  }

  private async tabCommand(
    entry: IEntry,
    command: Extract<BrowserClientCommand, { t: "tab-select" | "tab-new" | "tab-close" }>
  ): Promise<void> {
    const agent = entry.mode === "shared" ? this.options.runtime.peek(entry.sessionId ?? "") : undefined;
    if (agent === undefined) return;
    if (command.t === "tab-select") await agent.switchTab(command.id);
    if (command.t === "tab-new") await agent.newTab();
    if (command.t === "tab-close") {
      await agent.closeTab(command.id);
      // The view left while its tab was closing: the browser is no longer its to fill.
      if (entry.ended || entry.mode !== "shared") return;
      // Closing the last tab leaves a blank one, never an empty browser.
      if (agent.listTabs().length === 0) await agent.newTab();
    }
  }

  private onRuntimeEvent(event: BrowserRuntimeEvent): void {
    const { sessionId } = event;
    if (event.type !== "busy") this.sessionPermissions.delete(sessionId);
    for (const entry of [...this.entries.values()]) {
      if (entry.sessionId !== sessionId || entry.mode !== "shared") continue;
      if (event.type === "busy") entry.view.send({ t: "agent", busy: event.busy });
      else void this.onAgentGone(entry, event.type === "closed");
    }
  }

  /** The agent's browser closed or restarted: the panel comes back to the next one. */
  private async onAgentGone(entry: IEntry, ended = false): Promise<void> {
    // A browser ended on purpose gets a code the panel does not retry, or it would start again.
    await this.end(
      entry,
      ended ? { code: CLOSE_GONE, reason: "gone" } : { code: CLOSE_RESTARTED, reason: "browser-restarted" }
    );
  }

  // Owned pages

  private async showOwned(entry: IEntry, url: string): Promise<void> {
    const { view } = entry;
    if (entry.mode === "owned" && view.tab !== undefined) {
      // The viewer came back before the page was closed: same page, same place.
      await view.refresh();
      view.send({ t: "tabs", tabs: [] });
      return;
    }
    await this.leavePage(entry);
    if (entry.ended) return;
    entry.mode = "owned";
    await this.options.requireChrome();
    // The end of the view already released the browser; another one would have no owner.
    if (entry.ended) return;
    this.manager ??= this.options.createManager();
    const { manager } = this;
    const tab = await manager.newTab();
    const discard = async (): Promise<void> => {
      await view.unbind();
      await manager.closeTab(tab.id).catch(quiet);
    };
    try {
      if (!entry.ended) await this.restrict(entry, tab);
      if (!entry.ended) await view.bind(tab, { shared: false, headless: true });
    } catch (error) {
      await discard();
      throw error;
    }
    // The view ended while its page was being prepared.
    if (entry.ended) return discard();
    view.send({ t: "tabs", tabs: [] });
    void this.options.runtime.trim().catch(quiet);
    if (url === "") return;
    // A refused address leaves a blank page, ready for another one.
    void view.navigate(await view.allow(url));
  }

  /** Rules of a page a view owns. It is not shown when one of them cannot be set. */
  private async restrict(entry: IEntry, { page, cdpSession: cdp }: IScreencastTab): Promise<void> {
    await cdp
      .send("Browser.setDownloadBehavior", { behavior: "deny" })
      .catch(() => cdp.send("Page.setDownloadBehavior", { behavior: "deny" }));
    await cdp.send("Page.setInterceptFileChooserDialog", { enabled: true });
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: SINGLE_PAGE_SCRIPT });
    // The browser closes every new window at once; the address it was for loads in the page.
    cdp.on("Page.windowOpen", ({ url }: { url: string }) => void this.followWindow(entry, url).catch(quiet));
    page.on("popup", (popup: IDriverPage) => void this.followPopup(entry, popup).catch(quiet));
    page.on("close", () => {
      // A page the view already left was closed by the view itself.
      if (entry.view.tab?.page === page) void this.end(entry, { code: CLOSE_RESTARTED, reason: "browser-closed" });
    });
  }

  /** Loads in the page the address of a window it asked for. */
  private async followWindow({ view }: IEntry, url: string): Promise<void> {
    if (!["", "about:blank"].includes(url)) await view.navigate(await view.allow(url));
  }

  /** A window that opened all the same is closed, and its address loads in the page. */
  private async followPopup(entry: IEntry, popup: IDriverPage): Promise<void> {
    if (["", "about:blank"].includes(popup.url())) await popup.waitForNavigation({ timeout: 3000 }).catch(quiet);
    const target = popup.url();
    await popup.close().catch(quiet);
    await this.followWindow(entry, target);
  }

  // Ends

  /** Leaves the page shown now: an owned one is closed, the agent's stays open. */
  private async leavePage(entry: IEntry): Promise<void> {
    const { view, mode } = entry;
    // Taken before any wait: the tab belongs to this browser, not to one that comes later.
    const { manager } = this;
    for (const off of entry.offs.splice(0)) off();
    const tab = view.tab;
    entry.mode = "pending";
    entry.lastTabs = "";
    await view.unbind();
    if (mode === "owned" && tab !== undefined) await manager?.closeTab(tab.id).catch(quiet);
  }

  private async end(entry: IEntry, close?: Omit<IBrowserCloseEvent, "t">): Promise<void> {
    if (entry.ended) return;
    entry.ended = true;
    clearTimeout(entry.grace);
    if (this.entries.get(entry.viewId) === entry) this.entries.delete(entry.viewId);
    const { sink } = entry.view;
    if (close !== undefined) sink?.close({ t: "close", ...close });
    await this.leavePage(entry);
    await entry.view.dispose();
    await this.releaseUnusedManager();
  }

  /** Closes the browser of the owned views when the last of them left it. */
  private async releaseUnusedManager(): Promise<void> {
    if (![...this.entries.values()].some((other) => other.mode === "owned")) await this.releaseManager();
  }

  private async releaseManager(): Promise<void> {
    const { manager } = this;
    this.manager = undefined;
    this.ownedPermissions = new PermissionStore();
    await manager?.cleanup().catch(quiet);
  }
}
