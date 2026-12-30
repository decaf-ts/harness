/**
 * @module harness-usage/ui/testing/setup
 * @description What the specs of the usage plugin share.
 */
import type { EnvironmentProviders, Provider } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateParser, TranslateService, provideTranslateService } from "@ngx-translate/core";
import { vi } from "vitest";
import { en as appEn, pt as appPt } from "@harness/testing/catalogs";
import pluginEn from "../i18n/en.json";
import pluginPt from "../i18n/pt.json";

/** The texts as the application shows them: those of the plugin under its own. */
const under = (app: any, plugin: typeof pluginEn) => ({
  ...app,
  harness: {
    ...app.harness,
    ai: { ...app.harness.ai, usage: { ...app.harness.ai.usage, ...plugin.harness.ai.usage } },
  },
  settings: {
    ...app.settings,
    menu: { ...app.settings?.menu, usage: plugin.settings.menu.usage },
  },
});
export const en = under(appEn, pluginEn);
export const pt = under(appPt, pluginPt);
export const texts = en.harness.ai.usage as typeof pluginEn.harness.ai.usage;

/** Router, texts in English, and no canvas: jsdom has none, and Apex asks for one. */
export function setup(providers: (Provider | EnvironmentProviders)[] = []): void {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
      ...providers,
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.setTranslation("pt", pt);
  translate.use("en");
}

/** Text in one line. */
export const flat = (node: Element | null | undefined): string => (node?.textContent ?? "").replace(/\s+/g, " ").trim();
