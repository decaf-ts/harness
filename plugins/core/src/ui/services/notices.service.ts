/**
 * @module harness-core/ui/services/notices
 * @description The notices of the tab and the shared plugin status of the browser tab.
 * @summary Holds the installed plugin statuses and the settings sections of the catalogue
 * (`GET /plugins`, `GET /plugins/ui-contributions`), reads them at start, on entering a page, on coming
 * back to the tab, on a notice and after a toggle, shares a read in flight between its callers and
 * publishes the active plugin ids. Status reads are guarded against a toggle that started before they
 * answered; a notice-triggered read that answers the same statuses reads once more so a slow turn-off
 * settles; errors carry the server's reason as `HarnessError`. The notices arrive through the updates
 * entry as pieces of the item `Notice` `all`; an update with no piece means "read the present state"
 * (the item started, the connection came back, or another tab joined). Notices are joined for at most
 * {@link NOTICE_DEBOUNCE_MAX_MS}. In the local page of the desktop app it asks
 * `GET /desktop/isolation` at start and shows the warning toast when commands are refused in the
 * confined modes.
 */
import { DestroyRef, Injectable, Injector, inject, signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { getNgxToast } from "@decaf-ts/for-angular";
import { firstValueFrom } from "rxjs";
import { HarnessError, NOTICE_UPDATES, READ_ITEM, type HarnessNotice, type HarnessReads } from "@decaf-ts/harness/shared";
import { failureReason } from "@decaf-ts/harness-plugin-sdk/utils";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../api/harness-api.service";
import { isDesktopApplication } from "../helpers/desktop";
import { setActivePlugins } from "../plugin/plugin-activity";
import { HARNESS_READS, HARNESS_UPDATES } from "../connection/connection.service";
import { DESKTOP_ISOLATION_NOTICE_KEY } from "../../shared/desktop";

/** One language of a text of the onboarding block of a plugin (`en` required, `pt` optional). */
export interface HarnessPluginOnboardingText {
  readonly en: string;
  readonly pt?: string;
}

/**
 * How a plugin is shown in the onboarding window's plugin step, read from its manifest
 * (`decaf.plugin.onboarding`). No `optional` means information only; no `selected` means not ticked.
 */
export interface HarnessPluginOnboardingView {
  readonly order?: number;
  readonly optional?: true;
  readonly selected?: true;
  readonly title: HarnessPluginOnboardingText;
  readonly description?: HarnessPluginOnboardingText;
}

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
  /** How the plugin is shown in the onboarding window's plugin step, from its manifest. */
  onboarding?: HarnessPluginOnboardingView;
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

/** Items the cache holds that belong to a plugin, named by its manifest id or package name. */
function readItemsOfPlugin(id: string): string[] {
  const name = id.toLowerCase();
  const bare = /(?:^|\/)harness-([^/]+)$/.exec(name)?.[1] ?? name;
  switch (bare) {
    case "core":
      return [READ_ITEM.GeneralSettings];
    case "workspaces":
      return [READ_ITEM.WorkspaceSettings];
    case "providers":
      return [READ_ITEM.ProviderDefault, READ_ITEM.Cli];
    case "open-in-app":
      return [READ_ITEM.OpenInApp];
    default:
      return [];
  }
}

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

/**
 * @description Shared plugin status, settings sections, and the notices of the tab
 * @class DcfHarnessNoticesService
 * @category Harness UI
 * @example
 * const notices = inject(DcfHarnessNoticesService);
 * notices.onNotice((notice) => { if (notice.type === "session-title") read(notice.sessionId); });
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessNoticesService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly reads: HarnessReads = inject(HARNESS_READS);

  private readonly statusList = signal<readonly HarnessPluginStatusView[]>([]);
  private readonly sections = signal<readonly HarnessSettingsSectionView[]>([]);
  private readonly listeners = new Set<(notice: HarnessNotice) => void>();
  private readonly connectedListeners = new Set<() => void>();

  private statusesPromise: Promise<readonly HarnessPluginStatusView[]> | null = null;
  private sectionsPromise: Promise<void> | null = null;
  private stopUpdates: (() => void) | undefined;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private rereadTimer: ReturnType<typeof setTimeout> | null = null;
  private buffered: HarnessNotice[] = [];
  private debounceFirstAt: number | null = null;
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
    this.destroyRef.onDestroy(() => {
      this.started = false;
      this.stopUpdates?.();
      this.stopUpdates = undefined;
      this.clearTimers();
    });
  }

  /**
   * Starts observing the notices of the tab through the updates entry; idempotent.
   * @summary The entry is taken from the injector here, never in a field: it needs the preferences
   * service, which needs the API client, which needs this service. An update with no piece is the
   * signal to read the present state; a piece is a notice.
   * @return {void}
   * @method
   */
  start(): void {
    if (this.started) return;
    this.started = true;
    // The entry needs HarnessPreferencesService, which needs HarnessApiClient, which needs this service.
    const updates = this.injector.get(HARNESS_UPDATES);
    this.stopUpdates = updates.observe(NOTICE_UPDATES, "all", (piece) => {
      if (piece === undefined) this.resync();
      else this.handleNotice(piece as HarnessNotice);
    });
    void this.checkDesktopIsolation();
  }

  /**
   * Shows the notice when the desktop app cannot isolate commands in the confined modes.
   * @summary Only the local page of the desktop application (`HARNESS_DESKTOP` true) asks the
   * server; a refusal becomes the application's warning toast with the text of
   * {@link DESKTOP_ISOLATION_NOTICE_KEY}, translated when a translator is present. The server logs
   * the same line once.
   * @return {Promise<void>} resolves once the notice was shown or the check ended.
   * @method
   */
  private async checkDesktopIsolation(): Promise<void> {
    if (!isDesktopApplication()) return;
    try {
      const answer = await this.fetchJson<{ isolated?: boolean }>("/desktop/isolation");
      if (answer?.isolated !== false) return;
      const message = this.translate
        ? await firstValueFrom(this.translate.get(DESKTOP_ISOLATION_NOTICE_KEY))
        : DESKTOP_ISOLATION_NOTICE_KEY;
      void getNgxToast().warn(message);
    } catch {
      // No notice from a route that cannot be read; the server log keeps the reason.
    }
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
   * Reads the installed plugin statuses, sharing a read in flight and the value held by the read cache.
   * @return {Promise<readonly HarnessPluginStatusView[]>} the statuses; rejects when the read fails.
   * @method
   */
  pluginStatuses(): Promise<readonly HarnessPluginStatusView[]> {
    if (this.statusesPromise) return this.statusesPromise;
    const version = this.statusVersion;
    const pending = this.reads
      .read(READ_ITEM.Plugins, "/plugins", () => this.fetchJson<HarnessPluginStatusView[]>("/plugins"))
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
   * @summary The status of the held list comes only from the answer of the server; an empty
   * answer rejects instead of becoming the position asked for.
   * @param {string} id - plugin package name or manifest id.
   * @param {boolean} enabled - whether to turn it on.
   * @return {Promise<HarnessPluginStatusView>} the updated status.
   * @throws {HarnessError} when the server refuses, or answers without the plugin state.
   * @method
   */
  async setPluginEnabled(
    id: string,
    enabled: boolean
  ): Promise<HarnessPluginStatusView> {
    const seq = (this.toggleSeq.get(id) ?? 0) + 1;
    this.toggleSeq.set(id, seq);
    this.statusVersion += 1;
    // The toggle changes the list and whatever the toggled plugin serves: drop both, also on refusal.
    this.reads.drop(READ_ITEM.Plugins);
    try {
      const result = await this.fetchJson<HarnessPluginStatusView>(
        `/plugins/${encodeURIComponent(id)}/${enabled ? "enable" : "disable"}`,
        { method: "POST" }
      );
      const current = this.statusList();
      if (!result || typeof result.name !== "string" || typeof result.enabled !== "boolean") {
        throw new HarnessError(
          `The server answered the toggle of "${id}" without the plugin state`,
          "NoticesRequestError",
          500
        );
      }
      const status: HarnessPluginStatusView = result;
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
    } finally {
      this.reads.drop(READ_ITEM.Plugins);
      for (const item of readItemsOfPlugin(id)) this.reads.drop(item);
    }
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
   * Subscribes to the item starting or the connection coming back.
   * @param {() => void} listener - called when the entry tells that the present state is to be read,
   * once it started, after a drop, after a hidden page is seen again, or when another tab joins.
   * @return {() => void} disposer that removes the listener.
   * @method
   */
  onConnected(listener: () => void): () => void {
    this.connectedListeners.add(listener);
    return () => void this.connectedListeners.delete(listener);
  }

  /** Reads once and tells the listeners that the connection came back. */
  private resync(): void {
    // The present state the server asks for is read again, not taken from the cache.
    this.reads.drop(READ_ITEM.Plugins);
    void this.pageEntered();
    for (const listener of [...this.connectedListeners]) listener();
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
    this.reads.drop(READ_ITEM.Plugins);
    await this.pageEntered().catch(() => undefined);
    if (statusesKey(this.statusList()) !== before && this.rereadTimer !== null) {
      clearTimeout(this.rereadTimer);
      this.rereadTimer = null;
    }
    if (statusesKey(this.statusList()) === before && this.rereadTimer === null) {
      this.rereadTimer = setTimeout(() => {
        this.rereadTimer = null;
        this.reads.drop(READ_ITEM.Plugins);
        void this.pageEntered();
      }, NOTICE_DEBOUNCE_MS);
    }
  }

  private clearTimers(): void {
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    if (this.rereadTimer !== null) clearTimeout(this.rereadTimer);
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
