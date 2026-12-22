/**
 * @module harness-browser/backend/services/BrowserRuntimeService
 * @description Agent browsers, one per harness session.
 */
import "reflect-metadata";
import { type MaybeContextualArg, Service, service } from "@decaf-ts/core";
import type { IBrowserDriver } from "../browser/driver.js";
import { BrowserManager, type IBrowserLaunchConfig } from "../browser/manager.js";
import { PlaywrightDriver } from "../browser/playwright-driver.js";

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
}

const RESTART_WAIT_MS = 30_000;

const ended = (): Error => new Error("The session of this browser ended");

/**
 * @description Owns the browser of every session.
 * @summary Registered as `harness-browser-runtime`. A browser starts with the first tab of its
 * session and is closed when the session is archived, when it restarts in another mode, or when
 * the plugin stops.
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
   */
  configure(options: IBrowserRuntimeOptions): void {
    this.options = options;
    this.driver = options.driver ?? new PlaywrightDriver();
    this.managers.clear();
    this.closing.clear();
    this.listeners.clear();
    this.busy.clear();
    this.endLifetimes();
  }

  /** Number of sessions that have a browser. */
  get activeSessions(): number {
    return this.managers.size;
  }

  /**
   * @description Listen to busy, closed and restarted events.
   * @param {Function} listener - called with each event.
   * @returns {Function} disposer that removes the listener.
   */
  subscribe(listener: (event: BrowserRuntimeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Whether a browser tool call is running for the session. */
  isBusy(sessionId: string): boolean {
    return this.busy.has(sessionId);
  }

  /** Marks the start or the end of a tool call; viewers see it, no input is blocked. */
  setBusy(sessionId: string, busy: boolean): void {
    if (busy === this.busy.has(sessionId)) return;
    if (busy) this.busy.add(sessionId);
    else this.busy.delete(sessionId);
    this.emit({ type: "busy", sessionId, busy });
  }

  /** The browser of a session when it has one; never creates it. */
  peek(sessionId: string): BrowserManager | undefined {
    return this.managers.get(sessionId);
  }

  /**
   * @description Signal of the life of a session, for what waits before it asks for a browser.
   * @param {string} sessionId - harness session id.
   * @returns {AbortSignal} aborted when the session is cleaned up or the plugin stops. A restart
   * does not abort it. After a cleanup a new call gets a new signal.
   */
  lifetime(sessionId: string): AbortSignal {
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
   */
  getManager(sessionId: string): BrowserManager {
    if (this.options === undefined || this.closing.has(sessionId)) throw new Error("Browser runtime is closing");
    let manager = this.managers.get(sessionId);
    if (manager === undefined) {
      const create = this.options.createManager ?? ((config, driver) => new BrowserManager(config, driver));
      manager = create(this.options.launchConfig(), this.driver);
      this.managers.set(sessionId, manager);
    }
    return manager;
  }

  /**
   * @description Close the browser of a session.
   * @param {string} sessionId - harness session id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async cleanupSession(sessionId: string, ...args: MaybeContextualArg<any>): Promise<void> {
    this.lifetimes.get(sessionId)?.abort(ended());
    this.lifetimes.delete(sessionId);
    const { log } = (await this.logCtx(args, "cleanupSession", true)).for(this.cleanupSession);
    if (!this.managers.has(sessionId)) return;
    try {
      await this.teardown(sessionId);
    } catch (error) {
      log.warn(`The browser of session "${sessionId}" did not close cleanly`, { error: String(error) });
    } finally {
      this.busy.delete(sessionId);
      this.emit({ type: "closed", sessionId });
    }
  }

  /**
   * @description Restart every browser with the launch settings as they are now.
   * @summary The tabs reopen in the same order with the same active tab.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async restartAll(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "restartAll", true)).for(this.restartAll);
    for (const sessionId of [...this.managers.keys()]) await this.restart(sessionId);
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
      let timer: ReturnType<typeof setTimeout> | undefined;
      let stop: () => void = () => undefined;
      const done = (): void => {
        if (timer !== undefined) clearTimeout(timer);
        stop();
        signal?.removeEventListener("abort", done);
        resolve();
      };
      stop = this.subscribe((event) => {
        if (event.type === "busy" && event.sessionId === sessionId && !event.busy) done();
      });
      timer = setTimeout(done, ms);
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
    await this.teardown(sessionId).catch(() => undefined);
    // The session ended with its old browser: nothing to reopen.
    if (lifetime.aborted) return;
    if (tabs.length > 0) {
      const fresh = this.getManager(sessionId);
      const reopened: string[] = [];
      for (const tab of tabs) {
        const opened = await fresh.newTab(tab.url === "about:blank" ? undefined : tab.url).catch(() => undefined);
        if (lifetime.aborted) return;
        reopened.push(opened?.id ?? "");
      }
      const active = reopened[tabs.findIndex((tab) => tab.isActive)];
      if (active) {
        await fresh.switchTab(active).catch(() => undefined);
        if (lifetime.aborted) return;
      }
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
