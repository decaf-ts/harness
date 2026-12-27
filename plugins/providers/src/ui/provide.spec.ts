import { TestBed } from '@angular/core/testing';
import { HARNESS_PROVIDERS_API, HARNESS_UI_API_BASE } from '@decaf-ts/harness-core/ui/common';
import { provideTranslateService, type TranslationObject } from '@ngx-translate/core';
import { I18nLoader } from '@decaf-ts/for-angular';
import { of } from 'rxjs';
import en from './i18n/en.json';
import pt from './i18n/pt.json';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { provideHarnessProviders } from './provide';

describe('providers chat', () => {
  afterEach(() => vi.unstubAllGlobals());

  function mount(answers: Record<string, [number, unknown]>) {
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const [status, body] = answers[`${init.method} ${url.replace('http://harness.test', '')}`] ?? [404, {}];
      return new Response(body === undefined ? '' : JSON.stringify(body), { status });
    });
    vi.stubGlobal('fetch', fetch);
    TestBed.configureTestingModule({
      providers: [{ provide: HARNESS_UI_API_BASE, useValue: 'http://harness.test' }, provideTranslateService(), provideHarnessProviders()],
    });
    return { api: TestBed.inject(HARNESS_PROVIDERS_API), fetch };
  }

  it('answers the chat from the routes of the server', async () => {
    const { api, fetch } = mount({
      'GET /ai/providers': [200, [{ id: 'p', models: ['m'] }]],
      'GET /providers/default': [200, { provider: 'p', model: 'm', updatedAt: 1 }],
      'PUT /providers/default': [200, { provider: 'p', model: 'm', updatedAt: 2 }],
    });
    expect(await api.aiProviders()).toEqual([{ id: 'p', models: ['m'] }]);
    expect(await api.providerDefault()).toEqual({ provider: 'p', model: 'm' });
    await api.setProviderDefault('p');
    expect(fetch.mock.calls.at(-1)?.[1].body).toBe('{"provider":"p"}');
  });

  it('has no default while none is stored, and rejects with the plugin off', async () => {
    const unset = mount({ 'GET /providers/default': [200, undefined] });
    expect(await unset.api.providerDefault()).toBeNull();
    TestBed.resetTestingModule();
    await expect(mount({}).api.providerDefault()).rejects.toThrow('HTTP 404');
  });
});

describe('texts of the providers plugin', () => {
  it('name no key the library catalog already has: that one would win over the plugin', () => {
    for (const [lang, mine] of [
      ['en', en],
      ['pt', pt],
    ] as const) {
      let library: TranslationObject = {};
      new I18nLoader({ get: () => of({}) } as never, [{ prefix: '', suffix: '.json' }])
        .getTranslation(lang)
        .subscribe((texts) => (library = texts));
      const theirs = (library as any).harness?.ai?.providers ?? {};
      expect(Object.keys(mine.harness.ai.providers).filter((key) => key in theirs && theirs[key] !== (mine.harness.ai.providers as any)[key])).toEqual([]);
    }
  });
});
