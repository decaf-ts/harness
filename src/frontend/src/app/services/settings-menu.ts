/**
 * @module app/services/settings-menu
 * @description Sidebar swap for the settings routes.
 * @summary The root shell sidebar builds its items from the route table. On the settings routes
 * the build handler returns the installed-plugin list instead (label = plugin name, url =
 * `/settings/<key>`, plus a back item), and the refresh handler rebuilds the sidebar on every
 * navigation and plugin-list change. Wiring lives in `app.config.ts`
 * (`provideDecafMenu({ handlers: { build: settingsMenuBuildHandler, refresh:
 * settingsMenuRefreshHandler } })` plus `provideAppInitializer(initSettingsMenu...)`), following
 * the cleancrew `appMenuBuild` reference.
 *
 * The harness has no `provideDecafDbAdapter`, so `getDbAdapterEnvInjector()` is unset here; the
 * Router and the `HarnessApiClient` are captured at bootstrap into module holders instead — menu
 * handlers run outside injection contexts and must never call `inject()` themselves.
 */
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { builMenu } from '@decaf-ts/for-angular';
import type {
  IDcfMenuItem,
  IDcfRouteOptions,
  MenuBuildHandler,
  MenuRefreshHandler,
} from '@decaf-ts/for-angular';
import { HarnessApiClient } from './harness-api.client';
import type { HarnessPluginStatus } from './harness-api.client';

/** Router and API client captured at bootstrap by {@link initSettingsMenu}. */
let appRouter: Router | null = null;
let appApi: HarnessApiClient | null = null;

/**
 * @description Capture the dependencies the menu handlers need.
 * @summary Called from `provideAppInitializer` in `app.config.ts`, inside the bootstrap
 * injection context, because handlers themselves run outside any injection context.
 * @param {{ router: Router; api: HarnessApiClient }} deps - Router and API client of the app.
 * @returns {void}
 */
export function initSettingsMenu(deps: { router: Router; api: HarnessApiClient }): void {
  appRouter = deps.router;
  appApi = deps.api;
}

/** Sidebar item state while the plugin list request is in flight. */
type SettingsPluginState =
  | { kind: 'loading' }
  | { kind: 'ready'; plugins: HarnessPluginStatus[] }
  | { kind: 'error' };

let pluginState: SettingsPluginState = { kind: 'loading' };
let pluginsPromise: Promise<void> | null = null;
const pluginListeners = new Set<() => void>();

/** Notify the sidebar that the plugin state changed; it rebuilds its items. */
function notifyPluginChange(): void {
  for (const listener of pluginListeners) listener();
}

/**
 * @description Start the cached plugin-list load.
 * @summary Resolves once the state leaves `loading`; the sidebar rebuilds on settle.
 * @returns {Promise<void>} Promise resolving when the plugin state is ready or errored.
 */
function ensurePlugins(): Promise<void> {
  if (!pluginsPromise) {
    pluginsPromise = (appApi ? appApi.plugins() : Promise.reject(new Error('HarnessApiClient unavailable')))
      .then((list) => {
        pluginState = { kind: 'ready', plugins: Array.isArray(list) ? list : [] };
        notifyPluginChange();
      })
      .catch(() => {
        pluginState = { kind: 'error' };
        notifyPluginChange();
      });
  }
  return pluginsPromise;
}

/**
 * @description Drop the cached plugin list so the next sidebar build reloads it.
 * @summary Call after a plugin enable/disable so the settings swap shows the new state.
 * @returns {void}
 */
export function invalidateSettingsPluginMenu(): void {
  pluginsPromise = null;
  pluginState = { kind: 'loading' };
  notifyPluginChange();
}

/** Shared icon for every plugin entry; verified in the for-angular Tabler sprite. */
const PLUGIN_MENU_ICON = 'ti-puzzle';

/** Sidebar item back to the system menu. */
function backItem(): IDcfMenuItem {
  return { label: 'settings.backToMenu', url: '/home', icon: 'ti-arrow-left' };
}

/**
 * @description Turn a plugin key into a human-readable label.
 * @summary Uses `plugin.id` when present; otherwise strips the npm scope and the `harness-`
 * prefix from the package name. Tokens split on `-`/`_` are title-cased (`gen-ui` -> `Gen UI`).
 * @param {HarnessPluginStatus} plugin - Installed plugin status.
 * @returns {string} Display label.
 */
function pluginLabel(plugin: HarnessPluginStatus): string {
  const raw = plugin.id
    ? plugin.id
    : plugin.name.replace(/^@[^/]+\//, '').replace(/^harness-/, '');
  return raw
    .split(/[._\-\s]+/)
    .filter(Boolean)
    .map((token) => {
      const lower = token.toLowerCase();
      if (lower === 'ui' || lower === 'ai') return lower.toUpperCase();
      if (lower === 'github') return 'GitHub';
      if (lower === 'genui') return 'Gen UI';
      return token.charAt(0).toUpperCase() + token.slice(1);
    })
    .join(' ');
}

/** Non-navigable menu row used by the loading, error and empty states. */
function stateItem(label: string, icon: string): IDcfMenuItem {
  return { label, icon };
}

/**
 * @description Sidebar items for the settings routes.
 * @summary Back item, one "Installed plugins" section heading and one entry per installed
 * plugin sorted by label; loading, error and empty states render as non-navigable rows.
 * @returns {IDcfMenuItem[]} Settings sidebar items.
 */
function settingsItems(): IDcfMenuItem[] {
  const items: IDcfMenuItem[] = [backItem(), { label: 'settings.pluginMenu', separator: true }];
  if (pluginState.kind === 'loading') {
    items.push(stateItem('settings.loading', 'ti-loader'));
    return items;
  }
  if (pluginState.kind === 'error') {
    items.push(stateItem('settings.loadError', 'ti-alert-triangle'));
    return items;
  }
  if (pluginState.plugins.length === 0) {
    items.push(stateItem('settings.empty', 'ti-package-off'));
    return items;
  }
  const entries = pluginState.plugins
    .map((plugin) => ({ plugin, label: pluginLabel(plugin) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  for (const { plugin, label } of entries) {
    items.push({
      label,
      url: `/settings/${plugin.id ? plugin.id : plugin.name}`,
      icon: PLUGIN_MENU_ICON,
      // Red status badge goes here once the menu item model supports one.
    });
  }
  return items;
}

/**
 * @description Menu build handler wired in `app.config.ts`.
 * @summary Returns the plain route items everywhere; under `/settings` it returns the plugin
 * list instead (plugin list loaded once through `HarnessApiClient.plugins()` and cached).
 * @param {IDcfRouteOptions[]} routes - Router configuration provided by the sidebar.
 * @returns {Promise<IDcfMenuItem[]>} Sidebar items.
 */
export const settingsMenuBuildHandler: MenuBuildHandler = async (routes: IDcfRouteOptions[]) => {
  const items = await builMenu(routes);
  const url = appRouter ? appRouter.url : '';
  if (!url.startsWith('/settings')) return items;
  await ensurePlugins();
  return settingsItems();
};

/**
 * @description Menu refresh handler wired in `app.config.ts`.
 * @summary Rebuilds the sidebar on every navigation (so leaving `/settings` restores the system
 * items) and whenever the plugin state changes, returning the teardown the sidebar calls on
 * destroy.
 * @param {() => void} refresh - Sidebar rebuild callback.
 * @returns {() => void} Teardown removing the listener.
 */
export const settingsMenuRefreshHandler: MenuRefreshHandler = (refresh) => {
  const navSub = appRouter
    ? appRouter.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(() => refresh())
    : null;
  pluginListeners.add(refresh);
  return () => {
    navSub?.unsubscribe();
    pluginListeners.delete(refresh);
  };
};
