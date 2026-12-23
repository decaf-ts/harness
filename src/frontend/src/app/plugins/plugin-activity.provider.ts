/**
 * @module app/plugins/plugin-activity.provider
 * @description Feeds the active-plugin signal read by the right panel and plugin seats.
 * @summary Reads `GET /plugins` at start, after the plugin catalogue stream settles, after the
 * settings toggle of the application and on window focus, and publishes the enabled plugin ids
 * through `setActivePlugins`. Frames of the catalogue stream can arrive while the loader is still
 * unwinding, before `enabled` flips, so a frame-triggered read that returns the same answer reads
 * once more. The same reads keep the settings sections the server publishes, for the settings
 * page. The service is started by an app initializer.
 */
import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { setActivePlugins } from '@harness/ui';
import {
  HarnessApiClient,
  type HarnessPluginStatus,
  type HarnessSettingsSection,
} from '../services/harness-api.client';

/** Wait after the last `plugin.catalog` frame before reading the statuses. */
export const PLUGIN_ACTIVITY_DEBOUNCE_MS = 300;

/** Previous active set, shared by the stream reader and the settings toggle. */
let lastKey: string | null = null;

/** Ids one plugin status answers to: manifest id, package name and its `harness-<id>` suffix. */
function idsOf(status: HarnessPluginStatus): string[] {
  const ids: string[] = [];
  if (typeof status.id === 'string' && status.id.length > 0) ids.push(status.id);
  if (typeof status.name === 'string' && status.name.length > 0) {
    ids.push(status.name);
    const suffix = /(?:^|\/)harness-([^/]+)$/.exec(status.name);
    if (suffix?.[1]) ids.push(suffix[1]);
  }
  return ids;
}

/**
 * @description Publish the active plugins from a status list
 * @summary Enabled statuses contribute their ids; the answer key lets a caller know whether the
 * active set changed since the last publication.
 * @param {ReadonlyArray<HarnessPluginStatus>} statuses - plugin statuses from `GET /plugins`.
 * @returns {boolean} true when the active set differs from the previous one.
 * @function applyPluginStatuses
 */
export function applyPluginStatuses(
  statuses: ReadonlyArray<HarnessPluginStatus>
): boolean {
  const ids = new Set<string>();
  for (const status of statuses) {
    if (status.enabled !== true) continue;
    for (const id of idsOf(status)) ids.add(id);
  }
  const next = [...ids].sort().join('\n');
  const changed = next !== lastKey;
  lastKey = next;
  setActivePlugins(ids);
  return changed;
}

/** Keeps the active-plugin signal in step with the server plugin statuses. */
@Injectable({ providedIn: 'root' })
export class DcfHarnessPluginActivity {
  private readonly api = inject(HarnessApiClient);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private reread: ReturnType<typeof setTimeout> | null = null;
  private reading = false;
  private queued = false;
  private stream: AbortController | null = null;
  private readonly published = signal<readonly HarnessSettingsSection[]>([], {
    equal: (left, right) => JSON.stringify(left) === JSON.stringify(right),
  });
  private readingSections: Promise<void> | null = null;

  /** Settings sections of the catalogue, plugins that are off included; the last ones read. */
  readonly settingsSections = this.published.asReadonly();
  private readonly onFocus = (): void => {
    void this.refresh(false);
  };

  /** Ends with the first read of the statuses, also when it fails; before it every plugin counts as active. */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.refresh(false);
    this.stream = this.api
      .startCatalogStream({
        onFrame: (frame) => {
          if (frame.channel === 'plugin.catalog') this.schedule();
        },
      })
      .controller;
    this.document.defaultView?.addEventListener('focus', this.onFocus);
    this.destroyRef.onDestroy(() => {
      this.document.defaultView?.removeEventListener('focus', this.onFocus);
      this.stream?.abort();
      this.clearTimers();
    });
  }

  /**
   * Reads the settings sections of the catalogue. Calls made during a read share it.
   * @returns {Promise<void>} resolves once {@link settingsSections} has them; rejects when the
   * catalogue cannot be read, which leaves the previous ones in place.
   */
  readSettingsSections(): Promise<void> {
    return (this.readingSections ??= this.api
      .uiContributions()
      .then((catalog) => {
        if (catalog) this.published.set(catalog.settings ?? []);
      })
      .finally(() => {
        this.readingSections = null;
      }));
  }

  /** Debounces the read after the last catalogue frame. */
  private schedule(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.refresh(true);
    }, PLUGIN_ACTIVITY_DEBOUNCE_MS);
  }

  /**
   * Reads the statuses and the settings sections once and publishes them.
   * @summary A read asked for while another is in flight runs again when it ends, so a toggle that
   * landed meanwhile is never lost. When a frame-triggered read finds the same answer, it reads
   * once more after the same delay: the frame may have arrived before the loader flipped `enabled`.
   * @param {boolean} fromFrame - whether a catalogue frame asked for this read.
   * @returns {Promise<void>} resolves when the read and its publication end.
   */
  private async refresh(fromFrame: boolean): Promise<void> {
    if (this.reading) {
      this.queued = true;
      return;
    }
    this.reading = true;
    let changed: boolean | null = null;
    // Not awaited: the statuses do not wait for it. The settings page reports a failure when it needs a section.
    this.readSettingsSections().catch(() => undefined);
    try {
      const statuses = await this.api.pluginStatuses();
      if (Array.isArray(statuses)) changed = applyPluginStatuses(statuses);
    } catch {
      // A failed read leaves the previous answer in place.
    } finally {
      this.reading = false;
    }
    if (changed === false && fromFrame && this.reread === null) {
      this.reread = setTimeout(() => {
        this.reread = null;
        void this.refresh(false);
      }, PLUGIN_ACTIVITY_DEBOUNCE_MS);
    }
    if (this.queued) {
      this.queued = false;
      await this.refresh(false);
    }
  }

  private clearTimers(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    if (this.reread !== null) clearTimeout(this.reread);
    this.timer = null;
    this.reread = null;
  }
}
