/**
 * @module harness-browser/backend/services/BrowserRuntimeService
 * @description Agent browsers, one per harness session.
 */
import "reflect-metadata";
import { type MaybeContextualArg, Service, service } from "@decaf-ts/core";
import { withContext } from "../context.js";
import { BrowserError } from "../../shared/errors.js";
import type { IBrowserDriver, IDriverPage } from "../browser/driver.js";
import { BrowserManager, type IBrowserLaunchConfig } from "../browser/manager.js";
import { PlaywrightDriver } from "../browser/playwright-driver.js";
import type { IBrowserSessionTab } from "../../shared/protocol.js";
import { type BrowserTabService, storableAddress } from "./BrowserTabService.js";

/** What the viewers of an agent browser hear from the runtime. */
export type BrowserRuntimeEvent =
  | { type: "busy"; sessionId: string; busy: boolean }
  | { type: "closed"; sessionId: string }
  | { type: "restarted"; sessionId: string };

/** Collaborators of the runtime. */
export interface IBrowserRuntimeOptions {
  /** Launch settings, read each time a session gets a browser. */
  readonly launchConfig: () => IBrowserLaunchConfig;
  readonly driver?: IBrowserDriver;
  readonly createManager?: (config: IBrowserLaunchConfig, driver: IBrowserDriver) => BrowserManager;
  /** Longest time a restart waits for the tool call in flight, in ms. */
  readonly restartWaitMs?: number;
  /** Where the open tabs are kept across restarts; without it none is kept. */
  readonly store?: BrowserTabService;
  /** Most browser tabs the server keeps, stopped ones included. */
  readonly maxTabs?: number;
  /** Whether a panel shows the browser of the session right now. */
  readonly viewed?: (sessionId: string) => boolean;
  /** Browser pages that are not tabs of a session, counted by the same limit. */
  readonly others?: () => readonly IBrowserLimitCandidate[];
}

/** One browser page the tab limit may close. */
export interface IBrowserLimitCandidate {
  readonly id: string;
  readonly openedAt: number;
  readonly usedAt: number;
  readonly selectedAt: number;
  /** Whether it is in use and stays. */
  readonly inUse: () => boolean | Promise<boolean>;
  readonly close: () => Promise<void>;
}

const RESTART_WAIT_MS = 30_000;
/** Longest wait for a page to say whether it is loading or playing. */
const PROBE_MS = 1000;

const ended = (): Error => new BrowserError("The session of this browser ended");

/**
 * @description Owns the browser of every session.
 * @summary Registered as `harness-browser-runtime`. A browser starts with the first tab of its
 * session and ends when its panel tab is closed, when the session is archived, or when the plugin
 * stops. Its open tabs are stored, so that they come back stopped after a restart. Past the tab
 * limit the least recently used tab that is not in use is closed.
 * @class BrowserRuntimeService
 * @extends Service
 * @category Plugins
 */
@service("harness-browser-runtime")
export class BrowserRuntimeService extends Service {
  private readonly managers = new Map<string, BrowserManager>();
  private readonly closing = new Map<string, Promise<void>>();
  private readonly listeners = new Set<(event: BrowserRuntimeEvent) => void>();
  private readonly busy = new Set<string>();
  /** Sessions whose browser is being ended on purpose. */
  private readonly ending = new Set<string>();
  private readonly restarting = new Map<string, Promise<void>>();
  /** Restore of each browser, and those whose restore ended: only they are stored. */
  private readonly restores = new WeakMap<BrowserManager, Promise<void>>();
  private readonly stored = new WeakSet<BrowserManager>();
  /** Writes of the stored tabs, one at a time. */
  private writes: Promise<unknown> = Promise.resolve();
  private trimming: Promise<unknown> = Promise.resolve();
  /** Ends of the sessions something waits for. */
  private readonly lifetimes = new Map<string, AbortController>();
  private options: IBrowserRuntimeOptions | undefined;
  private driver: IBrowserDriver = new PlaywrightDriver();

  constructor() {
    super();
  }

  /**
   * @description Start a runtime with no browser.
   * @param {IBrowserRuntimeOptions} options - collaborators.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  configure(options: IBrowserRuntimeOptions, ...args: MaybeContextualArg<any>): void {
    const { log } = this.logCtx(withContext(args), this.configure);
    this.options = options;
    this.driver = options.driver ?? new PlaywrightDriver();
    this.managers.clear();
    this.closing.clear();
    this.listeners.clear();
    this.busy.clear();
    this.ending.clear();
    this.restarting.clear();
    this.endLifetimes();
    log.debug("Configured the agent browsers");
  }

  /** Number of sessions that have a browser. */
  get activeSessions(): number {
    return this.managers.size;
  }

  /**
   * @description Listen to busy, closed and restarted events.
   * @param {Function} listener - called with each event.
   * @returns {Function} disposer that removes the listener.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  subscribe(listener: (event: BrowserRuntimeEvent) => void, ...args: MaybeContextualArg<any>): () => void {
    this.logCtx(withContext(args), this.subscribe).log.silly("Listening to the agent browsers");
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Whether the browser of a session is being ended; its viewers hear it from the `closed` event.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  isEnding(sessionId: string, ...args: MaybeContextualArg<any>): boolean {
    this.logCtx(withContext(args), this.isEnding).log.silly(`Asked whether "${sessionId}" ends`);
    return this.ending.has(sessionId);
  }

  /**
   * Whether a browser tool call is running for the session.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  isBusy(sessionId: string, ...args: MaybeContextualArg<any>): boolean {
    this.logCtx(withContext(args), this.isBusy).log.silly(`Asked whether "${sessionId}" is busy`);
    return this.busy.has(sessionId);
  }

  /**
   * Marks the start or the end of a tool call; viewers see it, no input is blocked.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  setBusy(sessionId: string, busy: boolean, ...args: MaybeContextualArg<any>): void {
    this.logCtx(withContext(args), this.setBusy).log.silly(`Tool call of "${sessionId}" running: ${busy}`);
    if (busy === this.busy.has(sessionId)) return;
    if (busy) this.busy.add(sessionId);
    else {
      this.busy.delete(sessionId);
      this.managers.get(sessionId)?.touch();
    }
    this.emit({ type: "busy", sessionId, busy });
  }

  /**
   * The browser of a session when it has one; never creates it.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  peek(sessionId: string, ...args: MaybeContextualArg<any>): BrowserManager | undefined {
    this.logCtx(withContext(args), this.peek).log.silly(`Looked for the browser of "${sessionId}"`);
    return this.managers.get(sessionId);
  }

  /**
   * @description Signal of the life of a session, for what waits before it asks for a browser.
   * @param {string} sessionId - harness session id.
   * @returns {AbortSignal} aborted when the session is cleaned up or the plugin stops. A restart
   * does not abort it. After a cleanup a new call gets a new signal.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  lifetime(sessionId: string, ...args: MaybeContextualArg<any>): AbortSignal {
    this.logCtx(withContext(args), this.lifetime).log.silly(`Lifetime of "${sessionId}" asked`);
    if (this.options === undefined) return AbortSignal.abort(ended());
    let controller = this.lifetimes.get(sessionId);
    if (controller === undefined) {
      controller = new AbortController();
      this.lifetimes.set(sessionId, controller);
    }
    return controller.signal;
  }

  /**
   * @description The browser of a session, created on the first call.
   * @param {string} sessionId - harness session id.
   * @returns {BrowserManager} the manager; its process starts with the first tab.
   * @throws {Error} when the browser of the session is closing or the plugin stopped.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  getManager(sessionId: string, ...args: MaybeContextualArg<any>): BrowserManager {
    this.logCtx(withContext(args), this.getManager).log.silly(`Browser of "${sessionId}" asked`);
    if (this.options === undefined || this.closing.has(sessionId)) throw new BrowserError("Browser runtime is closing");
    let manager = this.managers.get(sessionId);
    if (manager === undefined) {
      const create = this.options.createManager ?? ((config, driver) => new BrowserManager(config, driver));
      const created = create(this.options.launchConfig(), this.driver);
      manager = created;
      this.managers.set(sessionId, created);
      created.changed = () => {
        this.sync(sessionId, created);
        void this.trim();
      };
    }
    return manager;
  }

  /**
   * @description Wait until no restart nor close of a session's browser is running.
   * @param {string} sessionId - harness session id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves when {@link getManager} gives a browser that stays.
   */
  async settled(sessionId: string, ...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "settled", true)).for(this.settled);
    await this.restarting.get(sessionId);
    await this.closing.get(sessionId)?.catch(() => undefined);
    log.silly(`The browser of "${sessionId}" is settled`);
  }

  /**
   * Whether the browser of a session is being restarted.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  isRestarting(sessionId: string, ...args: MaybeContextualArg<any>): boolean {
    this.logCtx(withContext(args), this.isRestarting).log.silly(`Asked whether "${sessionId}" restarts`);
    return this.restarting.has(sessionId);
  }

  /**
   * @description Bring back the stored tabs of a session into its browser, once for each browser
   * process.
   * @summary The tabs come back stopped and the selected one loads. Without a stored tab nothing is
   * launched.
   * @param {string} sessionId - harness session id.
   * @param {Function} check - the navigation rules of a typed address.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async restore(
    sessionId: string,
    check: (url: string) => Promise<string>,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "restore", true)).for(this.restore);
    const store = this.options?.store;
    if (store === undefined) return;
    const manager = this.getManager(sessionId);
    // A browser that crashed or was closed by hand has lost its tabs: they are brought back again.
    if (this.stored.has(manager) && !manager.isStarted()) {
      this.stored.delete(manager);
      this.restores.delete(manager);
    }
    let run = this.restores.get(manager);
    if (run === undefined) {
      run = manager.enqueue(async () => {
        await this.writes;
        const rows = await store.list(sessionId).catch((error: unknown) => {
          log.warn("The stored browser tabs could not be read", { error: String(error) });
          return undefined;
        });
        // Unread rows are left as they are; the browser works without them.
        if (rows === undefined) return;
        if (rows.length > 0) {
          await manager.restoreTabs(rows, check);
          log.debug(`Brought back ${rows.length} browser tabs of "${sessionId}"`);
        }
        this.stored.add(manager);
        this.sync(sessionId, manager);
      });
      this.restores.set(manager, run);
      run.catch(() => this.restores.delete(manager));
    }
    await run;
  }

  /**
   * @description Tabs of a session: those of its browser, else the stored ones. Never launches.
   * @param {string} sessionId - harness session id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IBrowserSessionTab[]>} tabs in the order they were opened.
   */
  async tabs(sessionId: string, ...args: MaybeContextualArg<any>): Promise<IBrowserSessionTab[]> {
    const { log } = (await this.logCtx(args, "tabs", true)).for(this.tabs);
    log.silly(`Tabs of "${sessionId}" asked`);
    const manager = this.managers.get(sessionId);
    const live = manager?.listTabs() ?? [];
    if (manager !== undefined && live.length > 0) {
      return live.map(({ id, url, title, isActive }) => ({
        id,
        url,
        title,
        active: isActive,
        stopped: manager.getTab(id)?.pending !== undefined,
      }));
    }
    await this.writes;
    const rows = (await this.options?.store?.list(sessionId)) ?? [];
    const selected = Math.max(...rows.map((row) => row.selectedAt));
    return rows.map(({ id, url, title, selectedAt }) => ({
      id,
      url,
      title: title || url,
      active: selectedAt === selected,
      stopped: true,
    }));
  }

  /**
   * @description Keep the server inside the tab limit.
   * @summary Closes the least recently used tab that is not in use: selected in a browser a panel
   * shows or the agent works in, loading, or playing. When all are in use it goes over.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async trim(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "trim", true)).for(this.trim);
    const run = this.trimming.then(async () => {
      const max = this.options?.maxTabs;
      if (max === undefined) return;
      const candidates = await this.candidates();
      let count = candidates.length;
      if (count <= max) return;
      candidates.sort(
        (left, right) =>
          left.usedAt - right.usedAt || left.selectedAt - right.selectedAt || left.openedAt - right.openedAt
      );
      for (const candidate of candidates) {
        if (count <= max) return;
        if (await candidate.inUse()) continue;
        await candidate.close();
        count -= 1;
        log.debug("Closed the least recently used browser tab");
      }
    });
    this.trimming = run.catch((error: unknown) => log.warn("The tab limit was not applied", { error: String(error) }));
    await this.trimming;
  }

  /** Every tab the limit counts: live ones, stored ones with no live page, and the others. */
  private async candidates(): Promise<IBrowserLimitCandidate[]> {
    const live = new Set<string>();
    const out: IBrowserLimitCandidate[] = [...(this.options?.others?.() ?? [])];
    for (const [sessionId, manager] of this.managers) {
      for (const { id, isActive } of manager.listTabs()) {
        const tab = manager.getTab(id);
        if (tab === undefined) continue;
        live.add(tab.recordId);
        out.push({
          id: tab.recordId,
          openedAt: tab.openedAt,
          usedAt: tab.usedAt,
          selectedAt: tab.selectedAt,
          inUse: async () => {
            if (isActive && (this.busy.has(sessionId) || this.options?.viewed?.(sessionId) === true)) return true;
            return tab.pending === undefined && (await loadingOrPlaying(tab.page));
          },
          close: async () => {
            // The last tab takes its browser with it.
            if (manager.listTabs().length === 1) await this.teardown(sessionId).catch(() => undefined);
            else await manager.closeTab(id).catch(() => undefined);
            await this.write(async () => this.options?.store?.remove(tab.recordId));
          },
        });
      }
    }
    await this.writes;
    for (const row of (await this.options?.store?.list()) ?? []) {
      if (live.has(row.id)) continue;
      const { id, openedAt, usedAt, selectedAt } = row;
      out.push({
        id,
        openedAt,
        usedAt,
        selectedAt,
        inUse: () => false,
        close: async () => {
          await this.write(async () => this.options?.store?.remove(id));
        },
      });
    }
    return out;
  }

  private write(task: () => Promise<unknown>): Promise<unknown> {
    // A failed write loses a restored tab, never the browser.
    this.writes = this.writes.then(task).catch((error: unknown) => {
      this.logCtx(withContext([]), this.write).log.warn("A browser tab was not stored", { error: String(error) });
    });
    return this.writes;
  }

  /**
   * Stores the tabs a browser has now and forgets those it closed. A browser that is closing,
   * stopping or gone changes nothing, so that its tabs come back.
   */
  private sync(sessionId: string, manager: BrowserManager): void {
    const store = this.options?.store;
    if (store === undefined || !this.stored.has(manager) || !manager.isStarted()) return;
    if (this.managers.get(sessionId) !== manager || this.closing.has(sessionId)) return;
    const tabs = manager.listTabs().flatMap(({ id }) => manager.getTab(id) ?? []);
    void this.write(async () => {
      const rows = await store.list(sessionId);
      // Asked again: a browser that died or closed meanwhile has lost tabs nobody closed.
      if (!manager.isStarted() || this.closing.has(sessionId) || this.managers.get(sessionId) !== manager) return;
      for (const row of rows) {
        if (!tabs.some((tab) => tab.recordId === row.id)) await store.remove(row.id);
      }
      for (const tab of tabs) {
        const url = storableAddress(tab.pending?.url ?? tab.page.url());
        const title = tab.pending?.title ?? (await tab.page.title().catch(() => ""));
        const { recordId: id, openedAt, usedAt, selectedAt } = tab;
        const next = { id, sessionId, url, title, openedAt, usedAt, selectedAt };
        const row = rows.find((other) => other.id === id);
        const same = (key: keyof typeof next): boolean => row?.[key] === next[key];
        if (!(Object.keys(next) as (keyof typeof next)[]).every(same)) await store.save(next);
      }
    });
  }

  /**
   * @description End the browser of a session and forget its tabs, also when none is running.
   * @param {string} sessionId - harness session id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async cleanupSession(sessionId: string, ...args: MaybeContextualArg<any>): Promise<void> {
    this.lifetimes.get(sessionId)?.abort(ended());
    this.lifetimes.delete(sessionId);
    const { log } = (await this.logCtx(args, "cleanupSession", true)).for(this.cleanupSession);
    const forget = (): Promise<unknown> =>
      this.write(async () => {
        const store = this.options?.store;
        for (const row of (await store?.list(sessionId)) ?? []) await store?.remove(row.id);
      });
    if (!this.managers.has(sessionId)) {
      await forget();
      return;
    }
    this.ending.add(sessionId);
    try {
      await this.teardown(sessionId);
    } catch (error) {
      log.warn(`The browser of session "${sessionId}" did not close cleanly`, { error: String(error) });
    } finally {
      await forget();
      this.busy.delete(sessionId);
      this.emit({ type: "closed", sessionId });
      this.ending.delete(sessionId);
    }
  }

  /**
   * @description Restart every browser with the launch settings as they are now.
   * @summary The tabs reopen in the same order with the same active tab.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async restartAll(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "restartAll", true)).for(this.restartAll);
    for (const sessionId of [...this.managers.keys()]) {
      const run = this.restart(sessionId).finally(() => this.restarting.delete(sessionId));
      this.restarting.set(sessionId, run);
      await run;
    }
    log.info("Restarted the agent browsers");
  }

  /**
   * @description Close every browser and refuse new ones until the next {@link configure}.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async dispose(...args: MaybeContextualArg<any>): Promise<void> {
    this.options = undefined;
    this.endLifetimes();
    const { log } = (await this.logCtx(args, "dispose", true)).for(this.dispose);
    // What a browser last showed is stored before it closes.
    await this.writes;
    await Promise.all(
      [...this.managers.keys()].map(async (sessionId) => {
        await this.teardown(sessionId).catch((error: unknown) => {
          log.warn(`The browser of session "${sessionId}" did not close cleanly`, { error: String(error) });
        });
        this.busy.delete(sessionId);
        // The session goes on: its viewers reconnect to whatever replaces this runtime.
        this.emit({ type: "restarted", sessionId });
      })
    );
  }

  private endLifetimes(): void {
    for (const controller of this.lifetimes.values()) controller.abort(ended());
    this.lifetimes.clear();
  }

  private emit(event: BrowserRuntimeEvent): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(event);
      } catch {
        // A viewer's failure must not break the agent's browser.
      }
    }
  }

  /** Resolves when no tool call runs for the session, after `ms`, or when the session ends. */
  private waitIdle(sessionId: string, ms: number, signal?: AbortSignal): Promise<void> {
    if (!this.busy.has(sessionId) || signal?.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      let stop: () => void = () => undefined;
      const done = (): void => {
        clearTimeout(timer);
        stop();
        signal?.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      stop = this.subscribe((event) => {
        if (event.type === "busy" && event.sessionId === sessionId && !event.busy) done();
      });
      signal?.addEventListener("abort", done, { once: true });
    });
  }

  private async restart(sessionId: string): Promise<void> {
    const lifetime = this.lifetime(sessionId);
    await this.waitIdle(sessionId, this.options?.restartWaitMs ?? RESTART_WAIT_MS, lifetime);
    if (lifetime.aborted) return;
    const old = this.managers.get(sessionId);
    if (old === undefined) return;
    const tabs = old.isStarted() ? old.listTabs() : [];
    const kept = tabs.map(({ id }) => old.getTab(id));
    await this.teardown(sessionId).catch(() => undefined);
    // The session ended with its old browser: nothing to reopen.
    if (lifetime.aborted) return;
    if (tabs.length > 0) {
      const fresh = this.getManager(sessionId);
      // The tabs come back from the old browser: nothing is restored from the store meanwhile.
      this.restores.set(fresh, Promise.resolve());
      const reopened: string[] = [];
      for (const [index, tab] of tabs.entries()) {
        const previous = kept[index];
        const identity = previous && {
          recordId: previous.recordId,
          openedAt: previous.openedAt,
          usedAt: previous.usedAt,
          selectedAt: previous.selectedAt,
        };
        // A stopped tab stays stopped, so that an address that fails to load is not lost.
        const url = previous?.pending || tab.url === "about:blank" ? undefined : tab.url;
        const opened = await fresh.newTab(url, identity).catch(() => undefined);
        if (lifetime.aborted) return;
        if (opened !== undefined && previous?.pending !== undefined) opened.pending = previous.pending;
        reopened.push(opened?.id ?? "");
      }
      const active = reopened[tabs.findIndex((tab) => tab.isActive)];
      if (active) {
        await fresh.switchTab(active).catch(() => undefined);
        if (lifetime.aborted) return;
      }
      this.stored.add(fresh);
      this.sync(sessionId, fresh);
    }
    this.emit({ type: "restarted", sessionId });
  }

  private async teardown(sessionId: string): Promise<void> {
    const pending = this.closing.get(sessionId);
    if (pending !== undefined) return pending;
    const manager = this.managers.get(sessionId);
    if (manager === undefined) return;
    const cleanup = manager.cleanup().finally(() => {
      // A new activation may already have a browser for the same session.
      if (this.managers.get(sessionId) === manager) this.managers.delete(sessionId);
      if (this.closing.get(sessionId) === cleanup) this.closing.delete(sessionId);
    });
    this.closing.set(sessionId, cleanup);
    return cleanup;
  }
}

/** Whether a page is still loading or plays audio or video. A page that does not answer, or fails to, stays. */
async function loadingOrPlaying(page: IDriverPage): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const probe = page.evaluate(() => {
    const scope = globalThis as unknown as {
      document: { readyState: string; querySelectorAll(selector: string): Iterable<{ paused: boolean }> };
    };
    const { document } = scope;
    return document.readyState !== "complete" || [...document.querySelectorAll("audio,video")].some((m) => !m.paused);
  });
  try {
    return await Promise.race([
      probe.then((value: unknown) => value === true),
      new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(true), PROBE_MS))),
    ]);
  } catch {
    // Mid-navigation the page cannot be asked.
    return true;
  } finally {
    clearTimeout(timer);
  }
}
