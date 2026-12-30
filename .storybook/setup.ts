/**
 * @module storybook/setup
 * @description Providers and decorators every story renders with.
 * @summary Shared by `preview.ts` and by the spec that mounts the stories in jsdom
 * (`src/frontend/src/stories.spec.ts`), so both render a story the same way.
 */
import { provideHttpClient } from '@angular/common/http';
import { inject, provideAppInitializer, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withDisabledInitialNavigation } from '@angular/router';
import { IonApp, provideIonicAngular } from '@ionic/angular';
import { TranslateService, type TranslationObject } from '@ngx-translate/core';
import { applicationConfig, moduleMetadata, type IStory, type Preview } from '@storybook/angular-vite';
import { addIcons } from 'ionicons';
import { checkmark, close, createOutline } from 'ionicons/icons';
import { take } from 'rxjs';
// The import of the library also registers its `@Dynamic` components.
import {
  provideDecafDarkMode,
  provideDecafDynamicComponents,
  provideDecafEnvironment,
  provideDecafI18nConfig,
} from '@decaf-ts/for-angular';
import { addPluginTexts } from '../plugins/core/src/ui/plugin/plugin-activity';
import { ThemePaletteService } from '../plugins/core/src/ui/theme/theme-palette.service';
import { DEFAULT_THEME_MODE } from '../plugins/core/src/ui/theme/theme-mode.service';
import { COMPONENT_SHELL } from '@harness/stories/contants';
import { Environment } from '../src/frontend/src/environments/environment';

// jsdom has no layout: CodeMirror measures text ranges when a story mounts a text editor.
if (typeof Range !== "undefined") {
  Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
}

// The app serves ionicons SVGs from /svg; Storybook does not, so the icons named directly are registered here.
addIcons({ checkmark, close, createOutline });

/**
 * @description The global decorators of the Storybook.
 * @summary Theme class on the document, the providers of the application and the bare `ion-app` frame.
 *
 * @param {Record<string, Record<string, TranslationObject>>} pluginTexts - Texts of each plugin, by
 * plugin folder and language.
 * @returns {NonNullable<Preview['decorators']>} The decorators, in the order Storybook applies them.
 */
export function storyDecorators(
  pluginTexts: Record<string, Record<string, TranslationObject>>
): NonNullable<Preview['decorators']> {
  return [
    (Story, context) => {
      // Persist the choice BEFORE Angular boots: NgxMediaService resolves its initial scheme
      // from this localStorage key, so the service and the class never fight each other.
      const theme = context.globals['colorScheme'] === 'light' ? 'light' : 'dark';
      localStorage.setItem('dcf-color-scheme', theme);
      const root = document.documentElement;
      root.classList.toggle('dcf-palette-dark', theme === 'dark');
      root.style.colorScheme = theme;
      const story = Story() as IStory;
      // The dark mode story turns the whole document dark. On the docs page that would reach every
      // other story, so the document goes back and only that story stays inside a dark element.
      if (context.viewMode === 'docs' && theme === 'light' && root.classList.contains('dcf-palette-dark')) {
        root.classList.remove('dcf-palette-dark');
        root.style.colorScheme = theme;
        localStorage.setItem('dcf-color-scheme', theme);
        return { ...story, template: `<div class="dcf-palette-dark">${story.template ?? ''}</div>` };
      }
      return story;
    },
    // Same change detection as the app (zone.js); zoneless is disabled in angular.json.
    applicationConfig({
      providers: [
        provideZoneChangeDetection({ eventCoalescing: true }),
        provideHttpClient(),
        // The catalogs of the application, over the texts of the library.
        ...provideDecafI18nConfig({ fallbackLang: 'en', lang: 'en' }, [{ prefix: './assets/i18n/', suffix: '.json' }]),
        // The texts of each plugin, which the application adds when it registers the plugin.
        provideAppInitializer(() => {
          Object.values(pluginTexts).forEach(addPluginTexts);
          inject(ThemePaletteService);
          inject(TranslateService).use('en').pipe(take(1)).subscribe();
        }),
        provideDecafEnvironment(Environment),
        // Boots the rendering engine with the @Dynamic registry (same as app.config) so
        // ngx-decaf-layout/crud-field resolve inside stories.
        provideDecafDynamicComponents(),
        provideRouter([], withDisabledInitialNavigation()),
        provideIonicAngular(),
        provideDecafDarkMode(DEFAULT_THEME_MODE),
      ],
    }),
    moduleMetadata({ imports: [IonApp] }),
    // Ionic components expect to live inside <ion-app>. Theme is controlled centrally by
    // the toolbar global (see globalTypes.colorScheme) — no per-canvas toggle buttons.
    // height: the ion-app is the positioned ancestor of every absolutely-positioned
    // ion-modal host; without an explicit height the canvas collapses to auto and
    // presented modals render 0px tall (the app gets full viewport from body rules).
    // The shell also scrolls: Ionic locks the body scroll, so taller content would be cut.
    // Metas built through getStoryMeta own their shell — their template already carries an
    // ion-app (component or page shell), so the global wrapper skips them instead of nesting
    // ion-app inside ion-app. Stories without one get the bare frame Ionic needs.
    (Story) => {
      const result = Story() as IStory;
      const template = typeof result === 'string' ? result : (result as IStory).template;
      if (typeof template === 'string' && template.includes('<ion-app')) {
        return result;
      }
      const wrapped = COMPONENT_SHELL.replace('${story}', () => template ?? '');
      return typeof result === 'string' ? { template: wrapped } : { ...result, template: wrapped };
    },
  ];
}
