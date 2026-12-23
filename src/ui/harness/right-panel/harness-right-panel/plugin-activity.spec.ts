import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  TranslateLoader,
  TranslateService,
  provideTranslateLoader,
  provideTranslateService,
  type TranslationObject,
} from '@ngx-translate/core';
import { type Observable, firstValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { addPluginTexts } from './plugin-activity';

/** The catalogue of the library has a string where the files plugin has a group. */
class Loader extends TranslateLoader {
  getTranslation(): Observable<TranslationObject> {
    return of({ harness: { workspaces: { files: 'Workspace files', title: 'Workspaces' } } });
  }
}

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
