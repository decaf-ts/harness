import { EnvironmentInjector, computed, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  TranslateLoader,
  TranslateService,
  provideTranslateLoader,
  provideTranslateService,
  type TranslationObject,
} from '@ngx-translate/core';
import { type Observable, firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { addPluginTexts, isPluginActive, setActivePlugins } from './plugin-activity';

/** The catalogue of the library has a string where the files plugin has a group. */
class Loader extends TranslateLoader {
  getTranslation(): Observable<TranslationObject> {
    return of({ harness: { workspaces: { files: 'Workspace files', title: 'Workspaces' } } });
  }
}

describe('setActivePlugins', () => {
  it('tells its readers only when the ids change, not on every read of the statuses', () => {
    setActivePlugins(null);
    let runs = 0;
    const browser = computed(() => [++runs, isPluginActive('browser')]);
    setActivePlugins(['git']);
    expect(browser()).toEqual([1, false]);
    setActivePlugins(['git']);
    expect(browser()).toEqual([1, false]);
    setActivePlugins(['git', 'browser']);
    expect(browser()).toEqual([2, true]);
    setActivePlugins(null);
  });
});

describe('addPluginTexts', () => {
  it('keeps the loaded texts, but a group of the plugin wins over a loaded string', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService({ loader: provideTranslateLoader(Loader) })] });
    const translate = TestBed.inject(TranslateService);
    runInInjectionContext(TestBed.inject(EnvironmentInjector), () =>
      addPluginTexts({ en: { harness: { workspaces: { files: { pick: 'Pick a file' }, title: 'Mine' } } } })
    );
    await firstValueFrom(translate.use('en'));
    expect(translate.instant('harness.workspaces.files.pick')).toBe('Pick a file');
    expect(translate.instant('harness.workspaces.title')).toBe('Workspaces');
  });
});

describe('addPluginTexts with many plugins', () => {
  const PLUGINS = 14;
  const ids = Array.from({ length: PLUGINS }, (_, index) => `p${index}`);

  class Catalogues extends TranslateLoader {
    getTranslation(lang: string): Observable<TranslationObject> {
      return of({ app: `app ${lang}` });
    }
  }

  it('writes a small multiple of the plugins per language load, and every text resolves', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService({ loader: provideTranslateLoader(Catalogues) })] });
    const translate = TestBed.inject(TranslateService);
    const write = translate.setTranslation.bind(translate);
    let writes = 0;
    // Past the cap nothing is written: the runaway loop ends in a failure and not in a hung run.
    const spy = vi.spyOn(translate, 'setTranslation').mockImplementation((...args) => {
      if (++writes <= 10 * PLUGINS) write(...args);
    });
    runInInjectionContext(TestBed.inject(EnvironmentInjector), () =>
      ids.forEach((id) =>
        addPluginTexts({ en: { app: 'no', [id]: { name: `${id} en` } }, pt: { app: 'no', [id]: { name: `${id} pt` } } })
      )
    );
    for (const [lang, loads] of [['en', 1], ['pt', 1], ['en', 0]] as const) {
      writes = 0;
      await firstValueFrom(translate.use(lang));
      expect(writes).toBeLessThanOrEqual(2 * PLUGINS * loads);
      expect(translate.instant('app')).toBe(`app ${lang}`);
      expect(ids.map((id) => translate.instant(`${id}.name`))).toEqual(ids.map((id) => `${id} ${lang}`));
    }
    spy.mockRestore();
  });
});
