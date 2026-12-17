import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import {
  CPTKN,
  provideDecafDarkMode,
  provideDecafDynamicComponents,
  provideDecafI18nConfig,
  provideDecafMenu,
  provideDecafPageTransition,
  provideDecafRoutes,
} from '@decaf-ts/for-angular';
import { AppRoutes } from './AppRoutes';
import { IonicRouteStrategy } from '@ionic/angular';

export const AppName = 'Harness';

export const appConfig: ApplicationConfig = {
  providers: [
    // ponytail: no provideDecafEnvironment/provideDecafDbAdapter yet; add them with src/environments and the data layer.
    { provide: CPTKN, useValue: provideDecafDynamicComponents() },
    provideDecafPageTransition(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideDecafDarkMode(),
    ...provideDecafI18nConfig({ fallbackLang: 'en', lang: 'en' }, [{ prefix: './assets/i18n/', suffix: '.json' }]),
    provideDecafMenu(),
    provideDecafRoutes(AppRoutes, { reuseStrategy: IonicRouteStrategy }),
  ],
};
