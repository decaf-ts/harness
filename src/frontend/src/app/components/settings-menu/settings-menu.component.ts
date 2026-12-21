/**
 * @module app/components/settings-menu
 * @description Settings menu of the harness client.
 * @summary Owns the logic of the plugin menu shown on the settings page: maps the static plugin
 * settings registry to the library menu item shape (`IDcfMenuItem`) and publishes it to the sidebar
 * through `MenuService` while the page route is active. Every registered plugin is listed, enabled
 * or not. It is also the producer of the model rendered by `main`: on each settings navigation it
 * clears {@link PageService}, resolves the plugin settings (default `memory`) and publishes a
 * new model instance.
 * @class SettingsMenuComponent
 * @memberOf module:app/components/settings-menu
 */
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import type { IDcfMenuItem } from '@decaf-ts/for-angular';
import { Dynamic } from '@decaf-ts/for-angular';
import { getPluginContributions } from '@decaf-ts/ui-decorators/plugin';
import { pluginIcon } from '@decaf-ts/harness/shared';
import type { PluginSettingsEntry } from '../../pages/settings/plugin-settings.registry';
import { PLUGIN_SETTINGS, findPluginSettings } from '../../pages/settings/plugin-settings.registry';
import { HarnessApiClient } from '../../services/harness-api.client';
import type { HarnessPluginStatus } from '../../services/harness-api.client';
import { MenuService } from '../../services/menu.service';
import { PageService } from '../../services/page.service';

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
  const panel = getPluginContributions(entry.model, 'panel')[0];
  const title = panel?.title?.trim();
  return title ? title : entry.label;
}

/** Whether a plugin status belongs to the registry key. */
function statusMatchesKey(status: HarnessPluginStatus, key: string): boolean {
  return (
    status.id === key ||
    status.name === key ||
    status.name.endsWith(`/${key}`) ||
    status.name.endsWith(`-${key}`)
  );
}

@Dynamic()
@Component({
  selector: 'app-settings-menu',
  standalone: true,
  templateUrl: './settings-menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsMenuComponent {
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
  /** Whether this instance currently owns the sidebar items. */
  private owns = false;
  /** Sequence guard for asynchronous plugin settings loads. */
  private mainSeq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.owns) this.menuService.clear();
    });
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
      this.pageService.clear(PAGE, 'model', 'title', 'plugin', 'save', 'reload');
      return;
    }
    void this.loadMain(plugin ?? DEFAULT_PLUGIN);
  }

  /** Clears `main`, loads the plugin settings and publishes a fresh model instance. */
  private async loadMain(key: string): Promise<void> {
    const seq = ++this.mainSeq;
    this.pageService.clear(PAGE, 'model', 'title', 'plugin', 'save', 'reload');
    const entry = findPluginSettings(key);
    if (!entry) return;
    try {
      const [values, statuses] = await Promise.all([
        entry.load ? entry.load(this.api) : Promise.resolve({ id: entry.key }),
        this.api.pluginStatuses().catch((): HarnessPluginStatus[] => []),
      ]);
      if (seq !== this.mainSeq) return;
      const plugin = statuses.find((status) => statusMatchesKey(status, entry.key));
      const model = new entry.model(values);
      Object.assign(model, values);
      this.pageService.set(PAGE, {
        model,
        title: pluginTitle(entry),
        plugin,
        save: entry.save,
        reload: () => this.loadMain(key),
      });
    } catch {
      if (seq === this.mainSeq) this.pageService.clear(PAGE, 'model', 'title', 'plugin', 'save', 'reload');
    }
  }
}
