/**
 * @module app/components/settings-menu
 * @description Settings menu of the harness client.
 * @summary Owns the logic of the settings menu shown on the settings page: maps the static
 * settings registry to the library menu item shape (`IDcfMenuItem`) and publishes it to the sidebar
 * through `MenuService` while the page route is active. Every registry entry is listed, enabled
 * or not. It is also the producer of the content rendered by `main`: on each settings navigation it
 * clears {@link PageService}, publishes the loading state, resolves the selected entry (default
 * `memory`) and publishes the model instance, the component-backed section, or the not-found or
 * error state with its retry closure. A section whose plugin is off reads nothing: it is published
 * with the `off` state, and it is loaded again when the plugin is switched on. The published `reload` refreshes the values of the model in
 * place after a save, so the form stays mounted.
 * {@link SettingsMenuService} does the work, once for the application; {@link SettingsMenuComponent}
 * is mounted by each settings page and only starts it.
 * @memberOf module:app/components/settings-menu
 */
import { ChangeDetectionStrategy, Component, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import type { IDcfMenuItem } from '@decaf-ts/for-angular';
import { Dynamic } from '@decaf-ts/for-angular';
import type { Model } from '@decaf-ts/decorator-validation';
import { getPluginContributions } from '@decaf-ts/ui-decorators/plugin';
import { HarnessError, pluginIcon } from '@decaf-ts/harness/shared';
import type { PluginSettingsEntry } from '../../pages/settings/plugin-settings.registry';
import { PLUGIN_SETTINGS, SETTINGS_ALIASES, findPluginSettings } from '../../pages/settings/plugin-settings.registry';
import { HarnessApiClient } from '../../services/harness-api.client';
import type { HarnessPluginStatus } from '../../services/harness-api.client';
import { MenuService } from '../../services/menu.service';
import { PageService } from '../../services/page.service';
import { asError } from '../../utils/errors';
import { leavesOf } from '../../utils/settings-values';

/** Page-store properties owned by the settings main slot. */
const MAIN_PROPS = [
  'model',
  'title',
  'section',
  'plugin',
  'save',
  'reload',
  'state',
  'error',
  'retry',
  'component',
  'componentInputs',
  'above',
  'fields',
  'heading',
  'gate',
  'switches',
  'autosave',
  'below',
  'tabs',
  'activeTab',
  'refreshed',
  'toggled',
  'about',
] as const;

/** Values written into a mounted settings form after a save. */
export interface SettingsRefresh {
  /** Model of the refreshed form. */
  readonly model: Model;
  /** Values of the model before the refresh, by control path: a control that differs was edited by the user. */
  readonly previous: Readonly<Record<string, unknown>>;
  /** Values read after the save. */
  readonly values: Readonly<Record<string, unknown>>;
}

/**
 * Longest wait for the answer of one settings request. The API client sets no limit, and a request
 * that never answers would keep the section busy.
 */
export const SETTINGS_REQUEST_LIMIT_MS = 30_000;

/**
 * Bounds the wait for a settings request. The request itself is not cancelled; its late answer is
 * ignored.
 * @param {Promise<T>} request - Pending request.
 * @returns {Promise<T>} The answer of the request.
 * @throws {HarnessError} When the request takes longer than {@link SETTINGS_REQUEST_LIMIT_MS}.
 */
export function withinLimit<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new HarnessError(`The server did not answer in ${SETTINGS_REQUEST_LIMIT_MS / 1000} seconds.`)),
      SETTINGS_REQUEST_LIMIT_MS
    );
  });
  return Promise.race([request, limit]).finally(() => clearTimeout(timer));
}

/** Result of a plugin toggle, shown by the switch of a mounted settings form. */
export interface SettingsToggle {
  /** Model of the form on screen when the toggle ended. */
  readonly model: Model;
  /** Resulting plugin status. */
  readonly enabled: boolean;
}

/** Page name used to publish the settings model. */
const PAGE = 'settings';

/** Page-store key of one tab of a section. */
const tabPage = (key: string): string => `${PAGE}/${key}`;

/** A tab and the sections drawn under it. */
const sectionsOf = (tab: PluginSettingsEntry): PluginSettingsEntry[] => [tab, ...(tab.blocks ?? [])];

/** Plugin whose settings model is shown when no plugin is selected. */
const DEFAULT_PLUGIN = 'memory';

/** Plugin key of `/settings/<plugin>`, or `null` on the bare route or outside settings. */
function pluginFromUrl(url: string): string | null | undefined {
  const path = url.split(/[?#]/)[0];
  const match = /^\/settings(?:\/([^/]+))?\/?$/.exec(path);
  if (!match) return undefined;
  if (!match[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/** Humanized title published by the plugin's `@panel` metadata, falling back to the registry label. */
function pluginTitle(entry: PluginSettingsEntry): string {
  const panel = entry.model
    ? getPluginContributions(entry.model, 'panel')[0]
    : undefined;
  const title = panel?.title?.trim();
  return title ? title : entry.label;
}

/** Whether a plugin status is the one of the plugin that serves a section. */
function statusOfPlugin(status: HarnessPluginStatus, plugin: string): boolean {
  return status.id === plugin || status.name === `@decaf-ts/harness-${plugin}`;
}

/**
 * Producer of the settings menu and of the section shown by `main`. There is one for the application
 * because what it writes, the sidebar items and the page store, is shared: the router outlet keeps the
 * page left behind mounted, so with one producer per page every navigation loaded the section twice,
 * in no order, and a destroyed page removed the menu of the page on screen.
 */
@Injectable({ providedIn: 'root' })
export class SettingsMenuService {
  private readonly menuService = inject(MenuService);
  private readonly pageService = inject(PageService);
  private readonly api = inject(HarnessApiClient);
  private readonly router = inject(Router);
  /** Route base of the settings page. */
  private readonly base = '/settings';
  /** Menu items of the registered plugins. */
  private readonly items: IDcfMenuItem[] = PLUGIN_SETTINGS.map((entry) => ({
    label: entry.label,
    title: entry.label,
    url: `${this.base}/${encodeURIComponent(entry.key)}`,
    icon: entry.icon ?? pluginIcon(entry.key),
  }));
  /** Whether the sidebar currently shows the settings items. */
  private owns = false;
  /** Sequence guard for asynchronous plugin settings loads. */
  private mainSeq = 0;
  /** Last load of each page-store key: a newer load of the same key replaces the one in flight. */
  private readonly loads = new Map<string, number>();

  constructor() {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => {
        this.syncMenu();
        this.syncMain();
      });
    this.syncMenu();
    this.syncMain();
  }

  /** Pushes the plugin menu while on this page's route; releases it elsewhere. */
  private syncMenu(): void {
    const path = this.router.url.split(/[?#]/)[0];
    const mine = path === this.base || path.startsWith(`${this.base}/`);
    if (mine) {
      const published = [{ label: 'settings.backToMenu', url: '/home', icon: 'ti-arrow-left' }, ...this.items];
      this.menuService.set([...published]);
      this.owns = true;
      // The library menu may still be finishing its async route-driven build when the
      // page publishes explicit items; republish once after that build settles so the
      // explicit settings items win on a direct load.
      setTimeout(() => {
        if (this.owns) this.menuService.set([...published]);
      }, 0);
      return;
    }
    if (this.owns) {
      this.menuService.clear();
      this.owns = false;
    }
  }

  /** Resolves the plugin selected by the route and publishes a new model to `main`. */
  private syncMain(): void {
    const plugin = pluginFromUrl(this.router.url);
    if (plugin === undefined) {
      this.mainSeq++;
      this.clearPages();
      return;
    }
    const tab = plugin ? SETTINGS_ALIASES[plugin] : undefined;
    if (tab) {
      void this.router.navigateByUrl(`${this.base}/general#${tab}`, { replaceUrl: true });
      return;
    }
    void this.loadMain(plugin ?? DEFAULT_PLUGIN);
  }

  /** Drops what the section on screen published. */
  private clearPages(): void {
    const tabs = PLUGIN_SETTINGS.flatMap((entry) => entry.tabs ?? []).flatMap(sectionsOf);
    for (const page of [PAGE, ...tabs.map(({ key }) => tabPage(key))]) this.pageService.clear(page, ...MAIN_PROPS);
  }

  /**
   * Clears `main`, publishes the loading state, loads the plugin settings and publishes the
   * model, the component-backed section, or the not-found/error state with its retry closure.
   * @param {string} key - Plugin settings key from the route.
   * @returns {Promise<void>} Resolves when the publication for this sequence finishes.
   */
  private async loadMain(key: string): Promise<void> {
    const seq = ++this.mainSeq;
    this.clearPages();
    const entry = findPluginSettings(key);
    if (!entry?.tabs) return this.loadSection(entry, PAGE, seq);
    const wanted = this.router.url.split('#')[1];
    const activeTab = Math.max(0, entry.tabs.findIndex((tab) => tab.key === wanted));
    this.pageService.set(PAGE, {
      title: entry.label,
      tabs: entry.tabs.map((tab) => ({ title: tab.label, pages: sectionsOf(tab).map(({ key: section }) => tabPage(section)) })),
      activeTab,
    });
    await Promise.all(
      entry.tabs.flatMap(sectionsOf).map((section) => this.loadSection(section, tabPage(section.key), seq))
    );
  }

  /**
   * Loads one section, or one part of a tab, into its page-store key. A failed load is tried again only
   * there, so the others keep what was typed.
   */
  private async loadSection(
    entry: PluginSettingsEntry | undefined,
    page: string,
    seq: number
  ): Promise<void> {
    const load = (this.loads.get(page) ?? 0) + 1;
    this.loads.set(page, load);
    const stale = (): boolean => seq !== this.mainSeq || load !== this.loads.get(page);
    this.pageService.set(page, { state: 'loading' });
    if (!entry) {
      this.pageService.set(page, { state: 'notFound' });
      return;
    }
    // Published while loading too: a save or a plugin toggle that ends now must restart this load,
    // which may have read the settings or the plugin status before it landed.
    this.pageService.set(page, {
      section: entry.key,
      save: entry.save,
      reload: (saved: Record<string, unknown>) => this.refreshModel(entry, saved, page),
    });
    try {
      // The status comes first: a plugin that is off serves none of the routes `load` reads.
      const statuses = await this.api.pluginStatuses().catch((): HarnessPluginStatus[] => []);
      if (stale()) return;
      const id = entry.plugin ?? entry.switches;
      const plugin = id ? statuses.find((status) => statusOfPlugin(status, id)) : undefined;
      if (entry.plugin && plugin && !plugin.enabled) {
        this.pageService.set(page, {
          state: 'off',
          about: `settings.off.about.${id}`,
          title: pluginTitle(entry),
          plugin,
        });
        return;
      }
      const values = await (entry.load ? entry.load(this.api) : Promise.resolve({ id: entry.key }));
      if (stale()) return;
      this.pageService.clear(page, 'state', 'error', 'retry');
      if (entry.component) {
        this.pageService.set(page, {
          component: entry.component,
          componentInputs: values,
          title: pluginTitle(entry),
          plugin,
        });
        return;
      }
      if (!entry.model) {
        this.pageService.set(page, { state: 'notFound' });
        return;
      }
      const model = new entry.model(values);
      Object.assign(model, values);
      this.pageService.set(page, {
        model,
        above: entry.above,
        fields: entry.fields,
        heading: entry.heading,
        gate: entry.gate,
        switches: !!entry.switches,
        autosave: entry.autosave === true,
        below: entry.below,
        title: pluginTitle(entry),
        plugin,
      });
    } catch (error) {
      if (stale()) return;
      this.pageService.set(page, {
        state: 'error',
        error: asError(error).message,
        retry: () => this.loadSection(entry, page, seq),
      });
    }
  }

  /**
   * Refreshes the published section after a save. The model is updated in place, because a new
   * model or plugin reference makes the renderer destroy and rebuild the form, and `refreshed` tells
   * `main` which values to write into the mounted form. A section still loading is loaded again.
   * @param {PluginSettingsEntry} entry - Section whose settings are read.
   * @param {Record<string, unknown>} saved - Values just saved, used when the read fails.
   * @returns {Promise<void>} Resolves when the refresh is published, at most
   * {@link SETTINGS_REQUEST_LIMIT_MS} later; a read that takes longer counts as failed.
   */
  private async refreshModel(
    entry: PluginSettingsEntry,
    saved: Record<string, unknown>,
    page: string
  ): Promise<void> {
    const model = this.pageService.select<Model>(page, 'model')();
    if (!model) {
      void this.loadSection(entry, page, this.mainSeq);
      // The other tab of the same plugin was off too.
      for (const tab of PLUGIN_SETTINGS.flatMap(({ tabs }) => tabs ?? []))
        if (tab !== entry && this.pageService.select<string>(tabPage(tab.key), 'state')() === 'off')
          void this.loadSection(tab, tabPage(tab.key), this.mainSeq);
      return;
    }
    const read = await (entry.load && withinLimit(entry.load(this.api)).catch(() => undefined));
    const values = { ...saved, ...read };
    // Read before the write below: the nested models are updated in place.
    const previous = leavesOf(model as unknown as Record<string, unknown>);
    Object.assign(model, values);
    // A save and a plugin toggle can both refresh before `main` reads the first one: keep them in order.
    const earlier = this.pageService.select<readonly SettingsRefresh[]>(page, 'refreshed')() ?? [];
    this.pageService.set(page, {
      refreshed: [...earlier.slice(-4), { model, previous, values }] satisfies SettingsRefresh[],
    });
  }
}

/** Starts {@link SettingsMenuService} when a settings page is first mounted; it renders nothing. */
@Dynamic()
@Component({
  selector: 'app-settings-menu',
  standalone: true,
  templateUrl: './settings-menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsMenuComponent {
  constructor() {
    inject(SettingsMenuService);
  }
}
