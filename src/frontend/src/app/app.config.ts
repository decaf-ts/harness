import { ApplicationConfig, computed, inject, provideAppInitializer, provideZoneChangeDetection } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  CPTKN,
  DECAF_MENU_CONFIG,
  builMenu,
  provideDecafDarkMode,
  provideDecafDynamicComponents,
  provideDecafI18nConfig,
  provideDecafRoutes,
  toAngularRoutes,
} from '@decaf-ts/for-angular';
import type { IDecafMenuConfig } from '@decaf-ts/for-angular';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HARNESS_PREFERENCES_API,
  HARNESS_MERMAID_RENDERER,
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HARNESS_WORKSPACE_API,
  HARNESS_WORKSPACE_NOTICES,
  HARNESS_WORKSPACE_PAGE,
  HARNESS_SESSION_FOLLOWER,
  HARNESS_PAGE_UPDATES,
  DEFAULT_THEME_MODE,
  ThemeModeService,
  ThemePaletteService,
  isPluginActive,
} from '@decaf-ts/harness-core/ui/common';
import { WorkspaceService } from '@decaf-ts/harness-workspaces/ui/shell';
import { requestRightPanelEntry } from '@decaf-ts/harness-side-panel/ui/shell';
import { provideHarnessFiles } from '@decaf-ts/harness-files/ui/shell';
import { provideHarnessProviders } from '@decaf-ts/harness-providers/ui/shell';
import { provideHarnessPageTransition, provideHarnessPlugins } from '@decaf-ts/harness-core/ui/shell';
import { HARNESS_AUTH_APP, HARNESS_UPDATES, type HarnessAuthApp } from '@decaf-ts/harness-core/ui/shell';
import { HARNESS_PLUGINS } from './plugins/plugins.generated';
import { DcfHarnessNoticesService } from '@decaf-ts/harness-core/ui/shell';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { provideGenui } from '@decaf-ts/harness-genui/ui/shell';
import { SLOT_REGISTRY } from '@decaf-ts/harness-core/ui/slots';
import { SHELL_SLOTS } from './components/shell/slot.directive';
import { ShellMenuFooterComponent } from './components/menu-footer/shell-menu-footer.component';
import { MenuService } from './services/menu.service';
import { PageSlotsService } from './services/page-slots.service';
import { provideHarnessChat } from '@decaf-ts/harness-chat/ui/shell';
import { AppRoutes } from './AppRoutes';
import { IonicRouteStrategy } from '@ionic/angular';
import { harnessApiBaseInterceptor } from './services/harness-api-base.interceptor';
import { harnessAuthInterceptor } from './services/harness-auth.interceptor';
import { signInGuardedRoutes } from './guards/sign-in.guard';
import { signInDestination } from './services/sign-in-destination';
import { resolveHarnessApiBase, resolveHarnessApiToken, setHarnessApiToken } from './services/harness-api.client';
import { HarnessAgentChatTransport } from './transport/harness-agent-chat.transport';
import { HarnessSessionFollower } from './transport/session.follower';
import { HarnessAgentCommandTransport } from './transport/harness-agent-command.transport';
import { HarnessApiClient } from './services/harness-api.client';
import { HarnessShortcutsService } from './services/harness-shortcuts.service';
import { HARNESS_SHORTCUTS } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessStartService } from './start/start.service';

/** First path of a page -> id of the plugin that draws it; its menu item is gone while the plugin is off. */
export const PLUGIN_PATHS: Record<string, string> = { orchestration: "board", projects: "projects", "studio/workflows": "studio.workflows", "studio/prompts": "prompt-studio" };

/**
 * @description Configuration of the library menu: the items a page pushed to {@link MenuService} in place of those of the
 * routes, and the footer of the application.
 * @return {IDecafMenuConfig} The configuration the library shell reads.
 */
function menuConfig(): IDecafMenuConfig {
  const menu = inject(MenuService);
  const plugins = toObservable(
    computed(() => Object.values(PLUGIN_PATHS).map((id) => isPluginActive(id)).join()),
  );
  return {
    footer: ShellMenuFooterComponent,
    handlers: {
      build: (routes) =>
        menu.items() ??
        builMenu(routes.filter((route) => isPluginActive(PLUGIN_PATHS[route.path ?? ""]))),
      refresh: (refresh: () => void) => {
        const changes = menu.itemsChange.subscribe(() => refresh());
        const active = plugins.subscribe(() => refresh());
        return () => {
          changes.unsubscribe();
          active.unsubscribe();
        };
      },
    },
  };
}

export const AppName = 'Harness';

export const appConfig: ApplicationConfig = {
  providers: [
    // ponytail: no provideDecafEnvironment/provideDecafDbAdapter yet; add them with src/environments and the data layer.
    { provide: CPTKN, useValue: provideDecafDynamicComponents() },
    provideAppInitializer(() => {
      const registry = inject(SLOT_REGISTRY);
      for (const slot of SHELL_SLOTS) {
        const key = `shell.${slot}`;
        if (!registry.spec(key)) {
          registry.declare(key, { kind: slot === 'right' ? 'list' : 'single' }, 'app-root-shell');
        }
      }
      inject(PageSlotsService);
      inject(ThemePaletteService);
      inject(ThemeModeService);
      inject(HarnessShortcutsService);
      inject(DcfHarnessStartService).start();
    }),
    provideHarnessPageTransition(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideDecafDarkMode(DEFAULT_THEME_MODE),
    ...provideDecafI18nConfig({ fallbackLang: 'en', lang: 'en' }, [{ prefix: './assets/i18n/', suffix: '.json' }]),
    { provide: DECAF_MENU_CONFIG, useFactory: menuConfig },
    provideDecafRoutes(
      signInGuardedRoutes(toAngularRoutes(AppRoutes)) as unknown as Parameters<typeof provideDecafRoutes>[0],
      { reuseStrategy: IonicRouteStrategy }
    ),
    provideHttpClient(withInterceptors([harnessApiBaseInterceptor, harnessAuthInterceptor])),
    {
      provide: HARNESS_AUTH_APP,
      useFactory: (): HarnessAuthApp => {
        const router = inject(Router);
        return {
          destination: () => signInDestination(router.url),
          token: {
            read: () => resolveHarnessApiToken(),
            save: (token) => setHarnessApiToken(token),
            clear: () => setHarnessApiToken(undefined),
          },
          assign: (url) => {
            const target = (globalThis as { location?: { assign(url: string): void } }).location;
            if (target) target.assign(url);
          },
        };
      },
    },
    { provide: HARNESS_UI_API_BASE, useFactory: () => resolveHarnessApiBase() },
    { provide: HARNESS_UI_API_TOKEN, useValue: resolveHarnessApiToken },
    ...provideGenui({
      actionUrl: `${resolveHarnessApiBase()}/genui/actions`,
      assetBaseUrl: `${resolveHarnessApiBase()}/genui/assets`,
      apiToken: resolveHarnessApiToken,
    }),
    { provide: HARNESS_WORKSPACE_API, useExisting: HarnessApiClient },
    { provide: HARNESS_WORKSPACE_PAGE, useExisting: WorkspaceService },
    { provide: HARNESS_WORKSPACE_NOTICES, useExisting: DcfHarnessNoticesService },
    { provide: HARNESS_SESSION_FOLLOWER, useExisting: HarnessSessionFollower },
    { provide: HARNESS_PAGE_UPDATES, useExisting: HARNESS_UPDATES },
    { provide: HARNESS_PREFERENCES_API, useExisting: HarnessApiClient },
    { provide: HARNESS_SHORTCUTS, useExisting: HarnessShortcutsService },
    // Loaded with the first preview that holds a mermaid block.
    {
      provide: HARNESS_MERMAID_RENDERER,
      useValue: () => import('@decaf-ts/harness-genui/ui').then((m) => m.DcfHarnessGenUiMermaidComponent),
    },
    provideHarnessProviders(),
    provideHarnessFiles(),
    provideHarnessChat({
      transport: HarnessAgentChatTransport,
      commands: HarnessAgentCommandTransport,
      skills: HarnessApiClient,
      openSkill: (name) => requestRightPanelEntry('skill.source', { name }),
    }),
    // Built at start, so the right panel knows which plugins are off before a card opens, and the
    // notices come through the updates entry, which rests while the tab is hidden.
    provideAppInitializer(() => {
      const notices = inject(DcfHarnessNoticesService);
      notices.start();
      inject(Router).events
        .pipe(filter((event) => event instanceof NavigationEnd))
        .subscribe(() => void notices.pageEntered());
    }),
    provideHarnessPlugins(HARNESS_PLUGINS, true),
  ],
};
