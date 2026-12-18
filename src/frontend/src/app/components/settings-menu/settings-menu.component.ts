/**
 * @module app/components/settings-menu
 * @description Settings menu of the harness client.
 * @summary Owns the logic of the plugin menu shown on the settings page: loads the installed
 * plugin list from `GET /plugins`, maps it to the library menu item shape (`IDcfMenuItem`) with a
 * humanized label, and logs the result. Wiring the items into the sidebar comes next.
 * @class SettingsMenuComponent
 * @memberOf module:app/components/settings-menu
 */
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import type { IDcfMenuItem } from '@decaf-ts/for-angular';
import { Dynamic } from '@decaf-ts/for-angular';
import { HarnessApiClient } from '../../services/harness-api.client';
import type { HarnessPluginStatus } from '../../services/harness-api.client';
import { MenuService } from '../../services/menu.service';

/**
 * @description Turns an id such as `gen-ui` or `memoryStore` into `Gen Ui` / `Memory Store`.
 * @summary Same rule as the server's `humanize` in `src/server/controllers/plugin-detail.ts`
 * (server code, not importable from the frontend, so the rule is repeated here).
 * @param {string} value - Raw id or name.
 * @returns {string} Title-cased words.
 */
function humanize(value: string): string {
  const spaced = value
    .replace(/[._:/-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  if (!spaced) return value;
  return spaced
    .split(/\s+/)
    .map((word) => (word.length ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

/** Route key of a plugin: its manifest id, or the package name when the server sends no id. */
function pluginKey(plugin: HarnessPluginStatus): string {
  return plugin.id ? plugin.id : plugin.name;
}

/** Name to humanize: the manifest id, or the package name without scope and `harness-` prefix. */
function pluginBaseName(plugin: HarnessPluginStatus): string {
  if (plugin.id) return plugin.id;
  return plugin.name.replace(/^@[^/]+\//, '').replace(/^harness-/, '');
}

/**
 * @description Maps one installed plugin to a library menu item.
 * @param {HarnessPluginStatus} plugin - Plugin as returned by `GET /plugins`.
 * @returns {IDcfMenuItem} Menu item: humanized `label`, package name as `title`, settings route as `url`.
 */
function toMenuItem(plugin: HarnessPluginStatus): IDcfMenuItem {
  return {
    label: humanize(pluginBaseName(plugin)),
    title: plugin.name,
    url: `/settings2/${encodeURIComponent(pluginKey(plugin))}`,
    icon: 'ti-puzzle',
  };
}

@Dynamic()
@Component({
  selector: 'app-settings-menu',
  standalone: true,
  templateUrl: './settings-menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsMenuComponent implements OnInit {
  private readonly api = inject(HarnessApiClient);
  private readonly menuService = inject(MenuService);
  private readonly router = inject(Router);
  private loaded: IDcfMenuItem[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.menuService.clear());
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.syncMenu());
  }

  /** Installed plugins as returned by the API. */
  readonly plugins = signal<HarnessPluginStatus[]>([]);

  /** Menu items mapped from {@link SettingsMenuComponent.plugins}, sorted by label. */
  readonly items = signal<IDcfMenuItem[]>([]);

  async ngOnInit(): Promise<void> {
    try {
      const list = await this.api.plugins();
      this.plugins.set(list);
      const items = list.map(toMenuItem).sort((a, b) => a.label.localeCompare(b.label));
      this.items.set(items);
      this.loaded = items;
      this.syncMenu();
    } catch {
      this.menuService.clear();
    }
  }

  /** Pushes the plugin menu while on `/settings2`; clears it elsewhere. */
  private syncMenu(): void {
    if (!this.router.url.startsWith('/settings2') || !this.loaded.length) {
      this.menuService.clear();
      return;
    }
    this.menuService.set([{ label: 'settings.backToMenu', url: '/home', icon: 'ti-arrow-left' }, ...this.loaded]);
  }
}
