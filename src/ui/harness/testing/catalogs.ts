import type { HttpClient } from '@angular/common/http';
import { I18nLoader } from '@decaf-ts/for-angular';
import type { TranslationObject } from '@ngx-translate/core';
import { of } from 'rxjs';

import appEn from '../../../frontend/src/assets/i18n/en.json';
import appPt from '../../../frontend/src/assets/i18n/pt.json';

/**
 * Loads one language as the application does: the library catalog with the app file merged on top.
 * @param {TranslationObject} app The app catalog of that language.
 * @param {string} lang The language id.
 * @return {TranslationObject} The merged catalog.
 */
function loadCatalog<T extends object>(app: T, lang: string): T & Record<string, any> {
  const http = { get: () => of(app) } as unknown as HttpClient;
  let catalog: TranslationObject = {};
  new I18nLoader(http, [{ prefix: '', suffix: '.json' }]).getTranslation(lang).subscribe((merged) => (catalog = merged));
  return catalog as T & Record<string, any>;
}

/** English texts as the application shows them. */
export const en = loadCatalog(appEn, 'en');
/** Portuguese texts as the application shows them. */
export const pt = loadCatalog(appPt, 'pt');
