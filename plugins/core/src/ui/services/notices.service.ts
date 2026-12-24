/**
 * @module harness-core/ui/services/notices
 * @description The one notice stream and the shared plugin status of the browser tab.
 * @summary Holds the installed plugin statuses and the settings sections of the catalogue
 * (`GET /plugins`, `GET /plugins/ui-contributions`), reads them at start, on entering a page, on coming
 * back to the tab, on a notice and after a toggle, shares a read in flight between its callers and
 * publishes the active plugin ids. It also keeps the single application notice stream open, one
 * connection per browser tab, only while the tab is visible: hiding the tab closes it after a short
 * delay, showing it opens it again and reads once, and a drop reconnects with backoff and reads once.
 */
import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, inject, signal } from "@angular/core";
import {
  NOTICE_SSE_EVENT,
  NOTICE_STREAM_PATH,
  type HarnessNotice,
} from "@decaf-ts/harness/shared";
import {
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  setActivePlugins,
} from "@harness/ui";

/** One installed plugin as `GET /plugins` returns it. */
export interface HarnessPluginStatusView {
  /** Package name, for example `@decaf-ts/harness-terminal`. */
  name: string;
  /** Stable manifest id, for example `terminal`; absent on older servers. */
  id?: string;
  version: string;
  directory: string;
  bundles: readonly string[];
  enabled: boolean;
  /** Part of the application: it cannot be turned off. */
  locked?: boolean;
  error?: string;
  approvalChannel?: "interactive" | "unavailable";
}

/** One settings section the server publishes, of a plugin that is on or off. */
export interface HarnessSettingsSectionView {
  pluginId: string;
  id: string;
  title: string;
  description?: string;
  order?: number;
  enabled: boolean;
}

/** Wait after the last notice before the reads a notice triggers run. */
export const NOTICE_DEBOUNCE_MS = 300;

/** Wait after the tab hides before the notice stream closes, so fast switching does not flap it. */
export const NOTICE_HIDE_DELAY_MS = 250;

/** First wait before reconnecting a dropped notice stream. */
export const NOTICE_RECONNECT_MIN_MS = 1_000;

/** Longest wait before reconnecting a dropped notice stream. */
export const NOTICE_RECONNECT_MAX_MS = 30_000;

/** Ids one plugin status answers to: manifest id, package name and its `harness-<id>` suffix. */
function idsOf(status: HarnessPluginStatusView): string[] {
  const ids: string[] = [];
  if (typeof status.id === "string" && status.id.length > 0) ids.push(status.id);
  if (typeof status.name === "string" && status.name.length > 0) {
    ids.push(status.name);
    const suffix = /(?:^|\/)harness-([^/]+)$/.exec(status.name);
    if (suffix?.[1]) ids.push(suffix[1]);
  }
  return ids;
}

/** Previous active set, shared by every status read of the tab. */
let lastActiveKey: string | null = null;

/**
 * @description Publish the active plugins from a status list
 * @summary Enabled statuses contribute their ids; the answer key lets a caller know whether the
 * active set changed since the last publication.
 * @param {ReadonlyArray<HarnessPluginStatusView>} statuses - plugin statuses from `GET /plugins`.
 * @returns {boolean} true when the active set differs from the previous one.
 * @function applyPluginStatuses
 */
export function applyPluginStatuses(
  statuses: ReadonlyArray<HarnessPluginStatusView>
): boolean {
  const ids = new Set<string>();
  for (const status of statuses) {
    if (status.enabled !== true) continue;
    for (const id of idsOf(status)) ids.add(id);
  }
  const next = [...ids].sort().join("\n");
  const changed = next !== lastActiveKey;
  lastActiveKey = next;
  setActivePlugins(ids);
  return changed;
}

/** Reads a notice SSE frame block; returns the notice carried by a `notice` event. */
function noticeOfBlock(block: string): HarnessNotice | undefined {
  let event = "message";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data += line.slice(5);
  }
  if (event !== NOTICE_SSE_EVENT || !data.trim().length) return undefined;
  try {
    const parsed = JSON.parse(data) as HarnessNotice;
    return parsed && typeof parsed.type === "string" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Resolves after `ms`, or at once when the signal aborts. */
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(done, ms);
    function done(): void {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

/**
 * @description Shared plugin status, settings sections, and the tab's single notice stream
 * @class DcfHarnessNoticesService
 * @category Harness UI
 * @example
 * const notices = inject(DcfHarnessNoticesService);
 * notices.onNotice((notice) => { if (notice.type === "session-title") read(notice.sessionId); });
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessNoticesService {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });

  private readonly statusList = signal<readonly HarnessPluginStatusView[]>([]);
  private readonly sections = signal<readonly HarnessSettingsSectionView[]>([]);
  private readonly listeners = new Set<(notice: HarnessNotice) => void>();
  private readonly connectedListeners = new Set<() => void>();

  private statusesPromise: Promise<readonly HarnessPluginStatusView[]> | null = null;
  private sectionsPromise: Promise<void> | null = null;
  private stream: AbortController | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = NOTICE_RECONNECT_MIN_MS;
  private buffered: HarnessNotice[] = [];
  private reconnecting = false;
  private started = false;

  /** Latest installed plugin statuses, published active plugins included. */
  readonly statuses = this.statusList.asReadonly();
  /** Latest settings sections of the catalogue, plugins that are off included. */
  readonly settingsSections = this.sections.asReadonly();

  /** Ends with the first read of the statuses, also when it fails; before it every plugin counts as active. */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.pluginStatuses().then(
      () => undefined,
      () => undefined
    );
    this.document.addEventListener("visibilitychange", this.onVisibility);
    this.destroyRef.onDestroy(() => {
      this.started = false;
      this.document.removeEventListener("visibilitychange", this.onVisibility);
      this.clearTimers();
      this.closeStream();
    });
  }

  /**
   * Starts the notice stream when the tab is visible; idempotent.
   * @return {void}
   * @method
   */
  start(): void {
    if (this.started) return;
    this.started = true;
    if (this.isVisible()) this.openStream();
  }

  /**
   * Reads the plugin statuses and the settings sections after entering a page.
   * @summary A read in flight is shared with the callers already waiting on it.
   * @return {Promise<void>} resolves when both reads settle.
   * @method
   */
  async pageEntered(): Promise<void> {
    await Promise.all([
      this.pluginStatuses().catch(() => undefined),
      this.readSettingsSections().catch(() => undefined),
    ]);
  }

  /**
   * Reads the installed plugin statuses, sharing a read in flight.
   * @return {Promise<readonly HarnessPluginStatusView[]>} the statuses; rejects when the read fails.
   * @method
   */
  pluginStatuses(): Promise<readonly HarnessPluginStatusView[]> {
    if (this.statusesPromise) return this.statusesPromise;
    const pending = this.fetchJson<HarnessPluginStatusView[]>("/plugins")
      .then((list) => {
        const statuses = Array.isArray(list) ? list : [];
        this.statusList.set(statuses);
        applyPluginStatuses(statuses);
        return statuses;
      })
      .finally(() => {
        if (this.statusesPromise === pending) this.statusesPromise = null;
      });
    this.statusesPromise = pending;
    return pending;
  }

  /**
   * Reads the settings sections of the catalogue; calls made during a read share it.
   * @return {Promise<void>} resolves once {@link settingsSections} has them; rejects when the
   * catalogue cannot be read, which leaves the previous ones in place.
   * @method
   */
  readSettingsSections(): Promise<void> {
    return (this.sectionsPromise ??= this.fetchJson<{ settings?: HarnessSettingsSectionView[] }>(
      "/plugins/ui-contributions"
    )
      .then((catalog) => {
        if (catalog && Array.isArray(catalog.settings)) this.sections.set(catalog.settings);
      })
      .finally(() => {
        this.sectionsPromise = null;
      }));
  }

  /**
   * Enables or disables one plugin and updates the held statuses at once.
   * @param {string} id - plugin package name or manifest id.
   * @param {boolean} enabled - whether to turn it on.
   * @return {Promise<HarnessPluginStatusView>} the updated status.
   * @method
   */
  async setPluginEnabled(
    id: string,
    enabled: boolean
  ): Promise<HarnessPluginStatusView> {
    const result = await this.fetchJson<HarnessPluginStatusView>(
      `/plugins/${encodeURIComponent(id)}/${enabled ? "enable" : "disable"}`,
      { method: "POST" }
    );
    const current = this.statusList();
    const status: HarnessPluginStatusView =
      result && typeof result.name === "string"
        ? result
        : ({
            ...(current.find((row) => row.name === id || row.id === id) ?? {}),
            id,
            name: id,
            enabled,
          } as HarnessPluginStatusView);
    const next = current.some((row) => row.name === status.name || row.id === status.id)
      ? current.map((row) =>
          row.name === status.name || (status.id && row.id === status.id) ? status : row
        )
      : [...current, status];
    this.statusList.set(next);
    applyPluginStatuses(next);
    return status;
  }

  /**
   * Subscribes to the notices of the tab.
   * @param {(notice: HarnessNotice) => void} listener - called once per notice, after the debounce.
   * @return {() => void} disposer that removes the listener.
   * @method
   */
  onNotice(listener: (notice: HarnessNotice) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /**
   * Subscribes to the notice stream opening again after a return to the tab or a drop.
   * @param {() => void} listener - called when the stream is open again.
   * @return {() => void} disposer that removes the listener.
   * @method
   */
  onConnected(listener: () => void): () => void {
    this.connectedListeners.add(listener);
    return () => void this.connectedListeners.delete(listener);
  }

  /** Whether the tab is visible. */
  private isVisible(): boolean {
    return this.document.visibilityState !== "hidden";
  }

  private readonly onVisibility = (): void => {
    if (!this.started) return;
    if (!this.isVisible()) {
      // A short delay avoids flapping when switching tabs fast.
      if (this.hideTimer !== null) return;
      this.hideTimer = setTimeout(() => {
        this.hideTimer = null;
        if (!this.isVisible()) this.closeStream();
      }, NOTICE_HIDE_DELAY_MS);
      return;
    }
    if (this.hideTimer !== null) clearTimeout(this.hideTimer);
    this.hideTimer = null;
    this.openStream();
    // Back in the tab: read the plugins and the session list once, so nothing missed stays missed.
    this.resync();
  };

  /** Reads once and tells the listeners that the connection came back. */
  private resync(): void {
    void this.pageEntered();
    for (const listener of [...this.connectedListeners]) listener();
  }

  /** Opens the single notice stream of the tab, unless one is already open. */
  private openStream(): void {
    if (this.stream || !this.started) return;
    const controller = new AbortController();
    this.stream = controller;
    void this.connect(controller);
  }

  /** Closes the notice stream of the tab. */
  private closeStream(): void {
    const stream = this.stream;
    this.stream = null;
    stream?.abort();
  }

  /** Reads the stream until it drops or the client leaves, then reconnects with backoff. */
  private async connect(controller: AbortController): Promise<void> {
    while (this.stream === controller && !controller.signal.aborted) {
      try {
        await this.readStream(controller);
      } catch {
        // A refused or dropped stream reconnects below.
      }
      if (this.stream !== controller || controller.signal.aborted) return;
      await wait(this.reconnectDelay, controller.signal);
      if (this.stream !== controller || controller.signal.aborted) return;
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, NOTICE_RECONNECT_MAX_MS);
      // A drop may have missed notices: read once before or when the stream comes back.
      this.reconnecting = true;
    }
  }

  /** Opens `GET /notices/stream` and dispatches every notice frame until it ends. */
  private async readStream(controller: AbortController): Promise<void> {
    const headers: Record<string, string> = { Accept: "text/event-stream" };
    const token = this.token?.();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    // PERSISTENT-CONNECTION: the one notice stream of the browser tab, open only while the tab is visible.
    const response = await fetch(`${this.trimmedBase()}${NOTICE_STREAM_PATH}`, {
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok || response.body === null) {
      throw new Error(`Notice stream did not answer (${response.status})`);
    }
    this.reconnectDelay = NOTICE_RECONNECT_MIN_MS;
    if (this.reconnecting) {
      this.reconnecting = false;
      this.resync();
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let rest = "";
    for (
      let part = await reader.read();
      !part.done && !controller.signal.aborted;
      part = await reader.read()
    ) {
      const blocks = (rest + decoder.decode(part.value, { stream: true }))
        .replace(/\r\n/gu, "\n")
        .split("\n\n");
      rest = blocks.pop() ?? "";
      for (const block of blocks) {
        const notice = noticeOfBlock(block);
        if (notice) this.handleNotice(notice);
      }
    }
  }

  /** Buffers one notice; a burst of notices runs its listeners and reads once after the debounce. */
  private handleNotice(notice: HarnessNotice): void {
    this.buffered.push(notice);
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.flushNotices();
    }, NOTICE_DEBOUNCE_MS);
  }

  /** Delivers the buffered notices and reads the plugins once when one of them names them. */
  private flushNotices(): void {
    const batch = this.buffered;
    this.buffered = [];
    if (!batch.length) return;
    for (const notice of batch) {
      for (const listener of [...this.listeners]) listener(notice);
    }
    if (batch.some((notice) => notice.type === "plugins")) {
      void this.pageEntered();
    }
  }

  private clearTimers(): void {
    if (this.hideTimer !== null) clearTimeout(this.hideTimer);
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    this.hideTimer = null;
    this.debounceTimer = null;
  }

  private trimmedBase(): string {
    return this.baseUrl.replace(/\/+$/, "");
  }

  private async fetchJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    const token = this.token?.();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const response = await fetch(`${this.trimmedBase()}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`Request "${path}" failed with status ${response.status}`);
    }
    return (await response.json()) as T;
  }
}
