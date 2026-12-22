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
import { PLUGIN_SETTINGS, findPluginSettings } from '../../pages/settings/plugin-settings.registry';
import { HarnessApiClient } from '../../services/harness-api.client';
import type { HarnessPluginStatus } from '../../services/harness-api.client';
import { MenuService } from '../../services/menu.service';
import { PageService } from '../../services/page.service';
import { asError } from '../../utils/errors';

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
  'below',
  'refreshed',
  'toggled',
  'about',
] as const;

/** Values written into a mounted settings form after a save. */
export interface SettingsRefresh {
  /** Model of the refreshed form. */
  readonly model: Model;
  /** Values of the model before the refresh: a control that differs was edited by the user. */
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
    icon: pluginIcon(entry.key),
  }));
  /** Whether the sidebar currently shows the settings items. */
  private owns = false;
  /** Sequence guard for asynchronous plugin settings loads. */
  private mainSeq = 0;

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
      this.pageService.clear(PAGE, ...MAIN_PROPS);
      return;
    }
    void this.loadMain(plugin ?? DEFAULT_PLUGIN);
  }

  /**
   * Clears `main`, publishes the loading state, loads the plugin settings and publishes the
   * model, the component-backed section, or the not-found/error state with its retry closure.
   * @param {string} key - Plugin settings key from the route.
   * @returns {Promise<void>} Resolves when the publication for this sequence finishes.
   */
  private async loadMain(key: string): Promise<void> {
    const seq = ++this.mainSeq;
    this.pageService.clear(PAGE, ...MAIN_PROPS);
    this.pageService.set(PAGE, { state: 'loading' });
    const entry = findPluginSettings(key);
    if (!entry) {
      this.pageService.set(PAGE, { state: 'notFound' });
      return;
    }
    // Published while loading too: a save or a plugin toggle that ends now must restart this load,
    // which may have read the settings or the plugin status before it landed.
    this.pageService.set(PAGE, {
      section: entry.key,
      save: entry.save,
      reload: (saved: Record<string, unknown>) => this.refreshModel(entry, saved),
    });
    try {
      // The status comes first: a plugin that is off serves none of the routes `load` reads.
      const statuses = await this.api.pluginStatuses().catch((): HarnessPluginStatus[] => []);
      if (seq !== this.mainSeq) return;
      const id = entry.plugin;
      const plugin = id ? statuses.find((status) => statusOfPlugin(status, id)) : undefined;
      if (plugin && !plugin.enabled) {
        this.pageService.set(PAGE, {
          state: 'off',
          about: `settings.off.about.${id}`,
          title: pluginTitle(entry),
          plugin,
        });
        return;
      }
      const values = await (entry.load ? entry.load(this.api) : Promise.resolve({ id: entry.key }));
      if (seq !== this.mainSeq) return;
      this.pageService.clear(PAGE, 'state', 'error', 'retry');
      if (entry.component) {
        this.pageService.set(PAGE, {
          component: entry.component,
          componentInputs: values,
          title: pluginTitle(entry),
          plugin,
        });
        return;
      }
      if (!entry.model) {
        this.pageService.set(PAGE, { state: 'notFound' });
        return;
      }
      const model = new entry.model(values);
      Object.assign(model, values);
      this.pageService.set(PAGE, {
        model,
        below: entry.below,
        title: pluginTitle(entry),
        plugin,
      });
    } catch (error) {
      if (seq !== this.mainSeq) return;
      this.pageService.set(PAGE, {
        state: 'error',
        error: asError(error).message,
        retry: () => this.loadMain(key),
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
    saved: Record<string, unknown>
  ): Promise<void> {
    const model = this.pageService.select<Model>(PAGE, 'model')();
    if (!model) {
      void this.loadMain(entry.key);
      return;
    }
    const read = await (entry.load && withinLimit(entry.load(this.api)).catch(() => undefined));
    const values = { ...saved, ...read };
    const previous = { ...model } as Record<string, unknown>;
    Object.assign(model, values);
    this.pageService.set(PAGE, { refreshed: { model, previous, values } satisfies SettingsRefresh });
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
