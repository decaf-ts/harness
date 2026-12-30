/**
 * @module app/start/start.service
 * @description The start owner of the page: it releases the static splash once the first route
 * ended and the foreground warm reads of the plugins that are on settled.
 * @summary The splash is drawn by `index.html` before any script of the application and has its own
 * 10000 ms fail-safe. After the first `NavigationEnd` this service runs the `warm()` of every plugin
 * that is on: foreground reads hold the splash, background reads never do. The plugin statuses are
 * awaited (within the same 3000 ms limit) when the first route ends before `GET /plugins` answered, so
 * a plugin the server reports as off is asked nothing. A failed read never blocks it: the splash
 * leaves when the foreground reads settle or at most 3000 ms after the first route, and once. On the
 * desktop application it also sends `page_ready` to the shell so the window shows and the Tauri splash
 * closes.
 */
import { DOCUMENT } from "@angular/common";
import { Injectable, Injector, inject } from "@angular/core";
import { NavigationEnd, Router } from "@angular/router";
import { isDesktopApplication } from "@decaf-ts/harness-core/ui/common";
import {
  DcfHarnessNoticesService,
  activePluginWarmers,
  activePluginsKnown,
} from "@decaf-ts/harness-core/ui/shell";

/** Id of the static splash drawn by `index.html`. */
export const SPLASH_ELEMENT_ID = "harness-splash";

/** Longest the page holds the splash after the first route ended. */
export const START_WARM_LIMIT_MS = 3000;

/** Longest the splash stays up when the application never reaches a first route (the inline fail-safe of `index.html` uses the same value). */
export const START_FAILSAFE_MS = 10_000;

/**
 * @description Removes the static splash from the document, when it is still there
 * @param {Document} [document] - the document; `globalThis.document` by default.
 * @return {void}
 * @function removeSplash
 */
export function removeSplash(document: Document | undefined = globalThis.document): void {
  document?.getElementById(SPLASH_ELEMENT_ID)?.remove();
}

/**
 * @description Tells the desktop shell that the page is ready to be shown
 * @summary Calls the Tauri command `page_ready` when the page runs inside the desktop application
 * and the bridge exists; it follows the current promise chain and uses no animation frame or timer,
 * because a hidden WebKitGTK page slows its timers.
 * @return {void}
 * @function sendPageReady
 */
export function sendPageReady(): void {
  const scope = globalThis as { __TAURI__?: { core?: { invoke?: (cmd: string) => Promise<unknown> }; invoke?: (cmd: string) => Promise<unknown> } };
  const invoke = scope.__TAURI__?.core?.invoke ?? scope.__TAURI__?.invoke;
  if (typeof invoke !== "function") return;
  void Promise.resolve(invoke("page_ready")).catch(() => undefined);
}

/**
 * @description Owner of the first start of the page: splash release and `page_ready`
 * @class DcfHarnessStartService
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessStartService {
  private readonly router = inject(Router, { optional: true });
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private started = false;
  private ended = false;
  private limitTimer: ReturnType<typeof setTimeout> | undefined;
  private failsafeTimer: ReturnType<typeof setTimeout> | undefined;
  private stopRoute: (() => void) | undefined;

  /**
   * @description Starts waiting for the first ended route and runs the warm reads then; idempotent
   * @return {void}
   * @method
   */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.failsafeTimer = setTimeout(() => this.end(), START_FAILSAFE_MS);
    if (!this.router) {
      this.warm();
      return;
    }
    const subscription = this.router.events.subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      subscription.unsubscribe();
      this.warm();
    });
    this.stopRoute = () => subscription.unsubscribe();
  }

  /**
   * Starts the warm reads of every plugin that is on; foreground reads hold the splash. Waits for the
   * plugin statuses when they are not read yet, bounded by the same splash limit.
   */
  private warm(): void {
    if (this.ended) return;
    this.limitTimer = setTimeout(() => this.end(), START_WARM_LIMIT_MS);
    if (activePluginsKnown()) {
      this.runWarm();
      return;
    }
    const notices = this.injector.get(DcfHarnessNoticesService, null);
    if (!notices) {
      this.runWarm();
      return;
    }
    void notices.ready.then(() => this.runWarm());
  }

  /** Runs the warm reads of the plugins the statuses report as on; does nothing once the splash ended. */
  private runWarm(): void {
    if (this.ended) return;
    const reads = activePluginWarmers().flatMap((warmer) => {
      try {
        return warmer();
      } catch {
        return [];
      }
    });
    const foreground: Promise<unknown>[] = [];
    for (const item of reads) {
      const run = Promise.resolve().then(() => item.load());
      if (item.background) {
        void run.catch(() => undefined);
      } else {
        foreground.push(run.then(() => undefined, () => undefined));
      }
    }
    void Promise.all(foreground).then(() => this.end());
  }

  /**
   * @description Releases the splash and tells the desktop shell, once
   * @return {void}
   * @method
   */
  end(): void {
    if (this.ended) return;
    this.ended = true;
    if (this.limitTimer !== undefined) clearTimeout(this.limitTimer);
    if (this.failsafeTimer !== undefined) clearTimeout(this.failsafeTimer);
    this.stopRoute?.();
    removeSplash(this.document);
    if (isDesktopApplication()) sendPageReady();
  }
}
