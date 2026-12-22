/**
 * @module harness-browser/backend/screencast/registry
 * @description Browser views by id: which page each one shows, and when it ends.
 * @summary A view of a session whose agent has a browser looks at that browser and never closes
 * its pages. Any other view owns one page of a browser started for the views.
 */
import { lookup } from "node:dns/promises";
import { BrowserBusyError, BrowserError, BrowserNoChromeError, BrowserNotFoundError } from "../../shared/errors.js";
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
import type { BrowserRuntimeEvent } from "../services/BrowserRuntimeService.js";
import {
  clampViewport,
  CLOSE_BUSY,
  CLOSE_FAILED,
  CLOSE_NO_CHROME,
  CLOSE_RESTARTED,
  CLOSE_SESSION_GONE,
  tabsEvent,
} from "./core.js";
import { SINGLE_PAGE_SCRIPT } from "./page-scripts.js";
import { PermissionStore } from "./permissions.js";
import { type IScreencastTab, ScreencastView } from "./view.js";

/** Agent browsers the views may look at. */
export interface IViewRuntime {
  peek(sessionId: string): BrowserManager | undefined;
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
  readonly sessionExists: (sessionId: string) => Promise<boolean>;
  /** Whether the agent browsers are headless. */
  readonly headless: () => boolean;
  /** Loopback addresses the server allows. */
  readonly allowedLoopback: string;
  readonly maxViews: number;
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
    entry.harnessPort = options.harnessPort;
    entry.view.setSink(sink);
    if (options.sessionId !== undefined) void this.checkSession(entry, options.sessionId);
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
    // A command sent right after the open is for the page that is still opening.
    await entry.opening?.catch(quiet);
    if (command.t === "tab-select" || command.t === "tab-new" || command.t === "tab-close") {
      await this.tabCommand(entry, command).catch(() => this.options.log?.(`The "${command.t}" command failed`));
      return;
    }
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
      ended: false,
    };
    const view = new ScreencastView(viewId, {
      policy: (url) =>
        urlPolicy(
          url,
          [this.options.allowedLoopback, entry.allowedLoopback].filter((list) => list.trim() !== "").join(","),
          this.options.resolveHost ?? resolveHost,
          entry.harnessPort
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

  private async checkSession(entry: IEntry, sessionId: string): Promise<boolean> {
    const exists = await this.options.sessionExists(sessionId);
    if (exists && !entry.ended) return true;
    if (entry.ended || entry.sessionId !== sessionId) return false;
    entry.view.send({ t: "error", code: "session-gone", message: "The session does not exist" });
    await this.end(entry, { code: CLOSE_SESSION_GONE, reason: "session-gone" });
    return false;
  }

  /** Chooses what the view shows: the agent's browser when there is one, else a page of its own. */
  private async show(entry: IEntry, url: string): Promise<void> {
    const { sessionId } = entry;
    if (sessionId !== undefined && !(await this.checkSession(entry, sessionId))) return;
    const agent = sessionId === undefined ? undefined : this.options.runtime.peek(sessionId);
    try {
      if (sessionId !== undefined && agent !== undefined && agent.listTabs().length > 0) {
        await this.showAgent(entry, sessionId, agent);
      } else {
        await this.showOwned(entry, url);
      }
    } catch (error) {
      // The limit of views ends the view and still answers the command. For any other end, nobody
      // is there to hear why the view did not open.
      if (!entry.ended || error instanceof BrowserBusyError) await this.failed(entry, error);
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

  private async showAgent(entry: IEntry, sessionId: string, agent: BrowserManager): Promise<void> {
    await this.leavePage(entry);
    if (entry.ended) return;
    entry.mode = "shared";
    entry.offs.push(agent.onChange(() => void this.follow(entry, agent).catch(quiet)));
    await this.follow(entry, agent);
    if (this.options.runtime.isBusy(sessionId)) entry.view.send({ t: "agent", busy: true });
  }

  /** Shows the active tab of the agent and the list of its tabs. */
  private follow(entry: IEntry, agent: BrowserManager): Promise<void> {
    const run = entry.following.catch(quiet).then(async () => {
      if (entry.ended || entry.mode !== "shared") return;
      if (!agent.isStarted()) {
        await this.onAgentGone(entry, entry.sessionId ?? "");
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
      if (entry.sessionId !== sessionId) continue;
      if (event.type === "busy") this.onBusy(entry, sessionId, event.busy);
      else if (entry.mode === "shared") void this.onAgentGone(entry, sessionId);
    }
  }

  private onBusy(entry: IEntry, sessionId: string, busy: boolean): void {
    if (entry.mode === "shared") {
      entry.view.send({ t: "agent", busy });
      return;
    }
    // The agent opened its browser while the panel showed a page of its own: the panel reconnects to it.
    const opened = !busy && (this.options.runtime.peek(sessionId)?.listTabs().length ?? 0) > 0;
    if (opened && entry.mode === "owned" && entry.view.sink !== undefined) {
      void this.end(entry, { code: CLOSE_RESTARTED, reason: "agent-browser-started" });
    }
  }

  /** The agent's browser closed or restarted: the panel comes back, unless its session is gone. */
  private async onAgentGone(entry: IEntry, sessionId: string): Promise<void> {
    const exists = await this.options.sessionExists(sessionId);
    // The view may have ended or moved to another session while the session was checked.
    if (entry.ended || entry.mode !== "shared" || (entry.sessionId ?? "") !== sessionId) return;
    await this.end(
      entry,
      exists
        ? { code: CLOSE_RESTARTED, reason: "browser-restarted" }
        : { code: CLOSE_SESSION_GONE, reason: "session-gone" }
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
    const owned = [...this.entries.values()].filter((other) => other.mode === "owned");
    // A page that waits for its viewer gives its place to one that has a viewer.
    const waiting = owned
      .filter((other) => other.view.sink === undefined)
      .sort((left, right) => left.detached - right.detached)[0];
    if (owned.length >= this.options.maxViews && waiting === undefined) {
      const message = `At most ${this.options.maxViews} browser views can be open at the same time`;
      view.send({ t: "error", code: "too-many", message });
      await this.end(entry, { code: CLOSE_BUSY, reason: "too-many" });
      throw new BrowserBusyError(message);
    }
    // Counted from here on, so that views opened at the same time respect the limit.
    entry.mode = "owned";
    if (owned.length >= this.options.maxViews && waiting !== undefined) void this.end(waiting).catch(quiet);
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
    if (![...this.entries.values()].some((other) => other.mode === "owned")) await this.releaseManager();
  }

  private async releaseManager(): Promise<void> {
    const { manager } = this;
    this.manager = undefined;
    this.ownedPermissions = new PermissionStore();
    await manager?.cleanup().catch(quiet);
  }
}
