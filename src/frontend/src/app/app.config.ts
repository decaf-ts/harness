import { ApplicationConfig, inject, provideAppInitializer, provideZoneChangeDetection } from '@angular/core';
import { Router } from '@angular/router';
import {
  CPTKN,
  provideDecafDarkMode,
  provideDecafDynamicComponents,
  provideDecafI18nConfig,
  provideDecafMenu,
  provideDecafPageTransition,
  provideDecafRoutes,
} from '@decaf-ts/for-angular';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HARNESS_UI_API_BASE } from '@decaf-ts/for-angular/harness-ui';
import { AppRoutes } from './AppRoutes';
import { IonicRouteStrategy } from '@ionic/angular';
import { harnessApiBaseInterceptor } from './services/harness-api-base.interceptor';
import { HarnessApiClient, resolveHarnessApiBase } from './services/harness-api.client';
import { initSettingsMenu } from './services/settings-menu';
import { settingsMenuBuildHandler, settingsMenuRefreshHandler } from './services/settings-menu';

export const AppName = 'Harness';

export const appConfig: ApplicationConfig = {
  providers: [
    // ponytail: no provideDecafEnvironment/provideDecafDbAdapter yet; add them with src/environments and the data layer.
    { provide: CPTKN, useValue: provideDecafDynamicComponents() },
    provideDecafPageTransition(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideDecafDarkMode(),
    ...provideDecafI18nConfig({ fallbackLang: 'en', lang: 'en' }, [{ prefix: './assets/i18n/', suffix: '.json' }]),
    provideDecafMenu({
      handlers: {
        build: settingsMenuBuildHandler,
        refresh: settingsMenuRefreshHandler,
      },
    }),
    provideAppInitializer(() => {
      const deps = { router: inject(Router), api: inject(HarnessApiClient) };
      initSettingsMenu(deps);
    }),
    provideDecafRoutes(AppRoutes, { reuseStrategy: IonicRouteStrategy }),
    provideHttpClient(withInterceptors([harnessApiBaseInterceptor])),
    { provide: HARNESS_UI_API_BASE, useFactory: () => resolveHarnessApiBase() },
  ],
};
