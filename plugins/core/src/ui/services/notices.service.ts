/**
 * @module harness-core/ui/services/notices
 * @description The one notice stream and the shared plugin status of the browser tab.
 * @summary Holds the installed plugin statuses and the settings sections of the catalogue
 * (`GET /plugins`, `GET /plugins/ui-contributions`), reads them at start, on entering a page, on coming
 * back to the tab, on a notice and after a toggle, shares a read in flight between its callers and
 * publishes the active plugin ids. Status reads are guarded against a toggle that started before they
 * answered; a notice-triggered read that answers the same statuses reads once more so a slow turn-off
 * settles; errors carry the server's reason as `HarnessError`. It also keeps the single application
 * notice stream open, one connection per browser tab, only while the tab is visible: hiding the tab
 * closes it after a short delay, showing it opens it again, every open (the first one included)
 * resyncs once the stream is really open, a drop reconnects with backoff, and notices are joined for
 * at most {@link NOTICE_DEBOUNCE_MAX_MS}.
 */
import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, inject, signal } from "@angular/core";
import {
  HarnessError,
  NOTICE_SSE_EVENT,
  NOTICE_STREAM_PATH,
  type HarnessNotice,
} from "@decaf-ts/harness/shared";
import { failureReason } from "@decaf-ts/harness-plugin-sdk/utils";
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

/** Longest a notice waits in the join before it is delivered. */
export const NOTICE_DEBOUNCE_MAX_MS = 1_000;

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

/** Comparable key of a plugin status list, to tell a changed answer from the same one. */
function statusesKey(statuses: ReadonlyArray<HarnessPluginStatusView>): string {
  return statuses
    .map(
      (status) =>
        `${status.name}:${status.id ?? ""}:${status.enabled === true ? "1" : "0"}:${status.error ?? ""}`
    )
    .sort()
    .join("\n");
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
  private rereadTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = NOTICE_RECONNECT_MIN_MS;
  private buffered: HarnessNotice[] = [];
  private debounceFirstAt: number | null = null;
  private streamOpen = false;
  private started = false;
  /**
   * Bumped when a toggle starts and again when it commits, so a status read
   * started before the toggle never applies its older answer over the toggle.
   */
  private statusVersion = 0;
  private readonly toggleSeq = new Map<string, number>();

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
    const version = this.statusVersion;
    const pending = this.fetchJson<HarnessPluginStatusView[]>("/plugins")
      .then((list) => {
        // A read that started before a toggle must not undo it.
        if (version !== this.statusVersion) return this.statusList();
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
    const seq = (this.toggleSeq.get(id) ?? 0) + 1;
    this.toggleSeq.set(id, seq);
    this.statusVersion += 1;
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
    if (this.toggleSeq.get(id) !== seq) return status;
    this.statusVersion += 1;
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
   * @param {(notice: HarnessNotice) => void} listener - called after the debounce, once per notice; once for all the
   * `plugins` notices of a burst.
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

  /**
   * Whether the notice stream of the tab is open now.
   * @return {boolean} true while the notice stream is open.
   * @method
   */
  isStreamOpen(): boolean {
    return this.streamOpen;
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
    const alreadyOpen = this.streamOpen;
    this.openStream();
    // A stream that never closed resyncs now; a new one resyncs once it is open.
    if (alreadyOpen) this.resync();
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
    this.streamOpen = false;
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
    }
  }

  /** Opens `GET /notices/stream` and dispatches every notice frame until it ends. */
  private async readStream(controller: AbortController): Promise<void> {
    const headers: Record<string, string> = { Accept: "text/event-stream" };
    const token = this.token?.();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    // PERSISTENT-CONNECTION: the one notice stream of the browser tab, open only while the tab is visible.
    let response: Response;
    try {
      response = await fetch(`${this.trimmedBase()}${NOTICE_STREAM_PATH}`, {
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
    } catch (error) {
      if (controller.signal.aborted) throw error;
      throw new HarnessError(
        error instanceof Error && error.message
          ? error.message
          : "Notice stream did not answer",
        "NoticeStreamError",
        503
      );
    }
    if (!response.ok || response.body === null) {
      const text = await response.text().catch(() => "");
      let body: unknown;
      try {
        body = text ? JSON.parse(text) : undefined;
      } catch {
        body = undefined;
      }
      throw new HarnessError(
        failureReason(body) ?? `Notice stream did not answer (${response.status})`,
        "NoticeStreamError",
        response.status
      );
    }
    this.reconnectDelay = NOTICE_RECONNECT_MIN_MS;
    this.streamOpen = this.stream === controller;
    // A connection that is really open reads once, including the first one.
    this.resync();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let rest = "";
    try {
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
    } finally {
      if (this.stream === controller) this.streamOpen = false;
    }
  }

  /** Buffers one notice; a burst of notices runs its listeners and reads once after the debounce. */
  private handleNotice(notice: HarnessNotice): void {
    this.buffered.push(notice);
    const now = Date.now();
    if (this.debounceFirstAt === null) this.debounceFirstAt = now;
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    const remainingMax = Math.max(
      0,
      this.debounceFirstAt + NOTICE_DEBOUNCE_MAX_MS - now
    );
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.debounceFirstAt = null;
      this.flushNotices();
    }, Math.min(NOTICE_DEBOUNCE_MS, remainingMax));
  }

  /**
   * Delivers the buffered notices and reads the plugins once when one of them names them. Turning a plugin on
   * sends a `plugins` notice for each thing it adds: they say nothing more than the first, which goes alone.
   */
  private flushNotices(): void {
    const first = this.buffered.find((notice) => notice.type === "plugins");
    const batch = this.buffered.filter((notice) => notice.type !== "plugins" || notice === first);
    this.buffered = [];
    if (!batch.length) return;
    for (const notice of batch) {
      for (const listener of [...this.listeners]) listener(notice);
    }
    if (first) {
      void this.refreshAfterPluginNotice();
    }
  }

  /**
   * Reads plugins and sections after a `plugins` notice.
   * @summary A notice can arrive while the loader still unwinds a slow turn-off, so a read that
   * answers the same statuses as before is repeated once after the debounce.
   */
  private async refreshAfterPluginNotice(): Promise<void> {
    const before = statusesKey(this.statusList());
    await this.pageEntered().catch(() => undefined);
    if (statusesKey(this.statusList()) !== before && this.rereadTimer !== null) {
      clearTimeout(this.rereadTimer);
      this.rereadTimer = null;
    }
    if (statusesKey(this.statusList()) === before && this.rereadTimer === null) {
      this.rereadTimer = setTimeout(() => {
        this.rereadTimer = null;
        void this.pageEntered();
      }, NOTICE_DEBOUNCE_MS);
    }
  }

  private clearTimers(): void {
    if (this.hideTimer !== null) clearTimeout(this.hideTimer);
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    if (this.rereadTimer !== null) clearTimeout(this.rereadTimer);
    this.hideTimer = null;
    this.debounceTimer = null;
    this.rereadTimer = null;
    this.debounceFirstAt = null;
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
    const text = await response.text().catch(() => "");
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      body = undefined;
    }
    if (!response.ok) {
      const reason = failureReason(body);
      const plain =
        !reason && text.trim().length > 0 && text.trim().length <= 500
          ? text.trim()
          : undefined;
      throw new HarnessError(
        reason ?? plain ?? `Request "${path}" failed with status ${response.status}`,
        "NoticesRequestError",
        response.status
      );
    }
    return (body ?? {}) as T;
  }
}
