/**
 * @module harness-usage/ui/places.spec
 * @summary The two places that show the usage, drawn for real: the tab of the providers settings, through its slot, and
 * the page of the application, through its route and guard.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { DcfRendererComponent, toAngularRoutes } from '@decaf-ts/for-angular';
import { provideHarnessPlugins, registerPluginPanels } from '@decaf-ts/harness-core/ui/shell';
import { ProvidersTabsLayoutModel } from '@decaf-ts/harness-providers/ui';
import { PROVIDERS_TRANSPORT, ProvidersPlugin } from '@decaf-ts/harness-providers/ui/shell';
import { panel } from '@decaf-ts/ui-decorators/plugin';
import { HARNESS_UI_API_BASE, setActivePlugins } from '@decaf-ts/harness-core/ui/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../../../src/frontend/src/app/AppRoutes';
import { usageGuard } from '../../../../src/frontend/src/app/guards/usage.guard';
import { UsagePageModel } from '../../../../src/frontend/src/app/pages/usage/UsagePageModel';
import { HarnessApiClient } from '../../../../src/frontend/src/app/services/harness-api.client';
import { lastDays } from './helpers/period';
import { UsagePlugin } from './plugin';
import { flat, setup, texts } from './testing/setup';

@Component({ imports: [DcfRendererComponent], template: '<ngx-decaf-renderer [model]="layout" />' })
class SettingsHost {
  readonly layout = new ProvidersTabsLayoutModel();
}

@Component({ imports: [DcfRendererComponent], template: '<ngx-decaf-renderer [model]="layout" />' })
class PageHost {
  readonly layout = new UsagePageModel();
}

@Component({ template: '' })
class HomeHost {}

@Component({ selector: 'ngx-decaf-test-other', template: 'the other screen' })
class OtherScreen {}

@panel({ id: 'other.tab', pluginId: 'other', slot: 'settings.providers.tab', title: 'Other', order: 9, component: 'Other' })
class OtherPanel {
  static readonly components = { Other: async () => OtherScreen };
}

const provider = {
  id: 'acme',
  label: 'Acme',
  baseUrl: 'https://acme.test/v1',
  protocol: 'openai-completions',
  models: [{ id: 'alpha' }],
  defaultModel: 'alpha',
  enabled: true,
  hasCredential: true,
  createdAt: 1,
  updatedAt: 1,
};
const ROW = {
  id: 'row-1',
  projectId: 'project-1',
  provider: 'openai',
  model: 'gpt-4o',
  inputTokens: 100,
  outputTokens: 200,
  totalCost: 1.5,
  currency: 'USD',
  createdAt: new Date().toISOString(),
};

describe('the places of the usage', () => {
  const fetch = vi.fn<(url: string) => Promise<Response>>();
  let statuses: { id: string; name: string; enabled: boolean }[];
  let fixture: ComponentFixture<unknown>;
  const cleanups: (() => void)[] = [];

  beforeEach(() => {
    statuses = ['providers', 'usage'].map((id) => ({ id, name: `@decaf-ts/harness-${id}`, enabled: true }));
    // The notices service reads which plugins are on with `fetch`; the rest is what the calls cost.
    fetch.mockReset().mockImplementation(async (url) => new Response(JSON.stringify(String(url).endsWith('/plugins') ? statuses : [ROW])));
    vi.stubGlobal('fetch', fetch);
    setup([
      provideRouter([
        { path: 'usage', canActivate: [usageGuard], component: PageHost },
        { path: '**', component: HomeHost },
      ]),
      provideHarnessPlugins([new ProvidersPlugin(), new UsagePlugin()]),
      { provide: HARNESS_UI_API_BASE, useValue: 'http://harness.test' },
      { provide: PROVIDERS_TRANSPORT, useValue: { list: async () => [provider], getDefault: async () => undefined, update: async () => provider } },
      {
        provide: HarnessApiClient,
        useValue: {
          pluginStatuses: async () => statuses,
          uiContributions: async () => ({ settings: [] }),
          startCatalogStream: () => ({ controller: new AbortController(), ready: Promise.resolve() }),
        },
      },
    ]);
  });

  afterEach(() => {
    fixture?.destroy();
    cleanups.splice(0).forEach((clean) => clean());
    setActivePlugins(null);
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  const turn = (...ids: string[]): void => {
    setActivePlugins(ids);
    TestBed.tick();
  };
  /** The tabs of the section, without the ones of the list of providers inside the first. */
  const tabs = (): HTMLElement[] => {
    const list = root().querySelector('ngx-decaf-tab [role="tablist"]')!;
    return list.classList.contains('hidden') ? [] : [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
  };
  const openTab = (title: string): void => tabs().find((tab) => flat(tab) === title)!.click();
  const baseUrl = (): HTMLInputElement => root().querySelector<HTMLInputElement>('input[name="baseUrl"]')!;
  const shown = (node: Element): boolean => !node.closest('[hidden]');
  /** Titles of level one a person or a screen reader finds. */
  const titles = (): string[] =>
    [...root().querySelectorAll('h1, [role="heading"][aria-level="1"]')].filter(shown).map(flat);
  const costs = (): string[] => fetch.mock.calls.map(([url]) => url).filter((url) => url.includes('/ai/cost'));

  async function settings(...ids: string[]): Promise<void> {
    turn(...ids);
    fixture = TestBed.createComponent(SettingsHost);
    document.body.appendChild(fixture.nativeElement);
    await until(() => expect(baseUrl()?.value).toBe(provider.baseUrl));
  }

  /** Both screens, in their order, with the call. */
  async function expectScreens(): Promise<void> {
    await until(() => {
      expect(root().querySelector('[data-testid="usage-cost-row-project-1-openai-gpt-4o"]')).not.toBeNull();
      expect(root().querySelectorAll('ngx-decaf-harness-usage-summary tbody tr')).toHaveLength(1);
    });
    const screens = root().querySelector('ngx-decaf-harness-usage-screens > div')!;
    expect([...screens.children].map(({ localName }) => localName)).toEqual([
      'ngx-decaf-harness-usage-attribution',
      'ngx-decaf-harness-usage-summary',
    ]);
    const { from, to } = lastDays(92);
    expect(costs()).toEqual([`http://harness.test/ai/cost?from=${from}&to=${to}`]);
  }

  it('C40 draws the two screens in the tab and in the page', async () => {
    await settings('providers', 'usage');
    expect(costs()).toEqual([]);
    openTab(texts.tab);
    await expectScreens();
    fixture.destroy();

    fetch.mockClear();
    fixture = TestBed.createComponent(PageHost);
    await expectScreens();
  });

  it('C42 off has no tab and no page', async () => {
    statuses[1].enabled = false;
    await settings('providers');
    expect(tabs().map(flat)).toContain('By key');
    expect(tabs().map(flat)).not.toContain(texts.tab);
    expect(root().textContent).not.toContain(texts.tab);

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/usage');
    expect(router.url).toBe('/home');
    const route = toAngularRoutes(AppRoutes).find(({ path }) => path === 'usage')!;
    expect(route.canActivate).toEqual([usageGuard]);
    expect(costs()).toEqual([]);
  });

  it('leaves the page and the tab when the plugin is turned off', async () => {
    const router = TestBed.inject(Router);
    turn('providers', 'usage');
    await router.navigateByUrl('/usage');
    expect(router.url).toBe('/usage');
    await settings('providers', 'usage');
    openTab(texts.tab);
    await until(() => expect(root().querySelector('ngx-decaf-harness-usage-screens')).not.toBeNull());
    turn('providers');
    await vi.waitFor(() => expect(router.url).toBe('/home'));
    await until(() => expect(root().querySelector('ngx-decaf-harness-usage-screens')).toBeNull());
    expect(shown(baseUrl())).toBe(true);
  });

  it('C44 the providers stay as they are in the first tab', async () => {
    await settings('providers', 'usage');
    expect(flat(tabs()[0])).toBe('By key');
    expect(tabs().filter((tab) => tab.getAttribute('aria-selected') === 'true').map(flat)).toEqual(['By key']);
    expect(tabs().map(flat)).toContain(texts.tab);
    const panel = root().querySelector('ngx-decaf-tab [role="tabpanel"]:not([hidden])')!;
    expect(panel.querySelector('ngx-decaf-harness-providers-list')).not.toBeNull();
    expect(panel.querySelector('ngx-decaf-harness-providers-models')).not.toBeNull();

    const field = baseUrl();
    field.value = 'https://typed.test/v1';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    openTab(texts.tab);
    await until(() => expect(shown(field)).toBe(false));
    // Also when the other tab leaves and comes back.
    turn('providers');
    fixture.detectChanges();
    turn('providers', 'usage');
    await until(() => expect(shown(field)).toBe(true));
    expect(baseUrl()).toBe(field);
    expect(field.value).toBe('https://typed.test/v1');
  });

  it('C45 the tab comes from the slot', async () => {
    cleanups.push(registerPluginPanels([OtherPanel]));
    await settings('providers');
    const names = tabs().map(flat);
    expect(names).toContain('By key');
    expect(names.indexOf('Other')).toBeGreaterThan(names.indexOf('By key'));
    expect(root().textContent).not.toContain('the other screen');
    openTab('Other');
    await until(() => expect(root().textContent).toContain('the other screen'));

    const folder = resolve(process.cwd(), '../../plugins/providers');
    const files = ['src', 'tests'].flatMap((name) =>
      readdirSync(join(folder, name), { recursive: true, encoding: 'utf8' }).map((file) => join(folder, name, file))
    );
    const named = [...files, join(folder, 'package.json')].filter(
      (file) => /\.(ts|html|json|md)$/.test(file) && /harness-usage|plugins\/usage|UsagePlugin/.test(readFileSync(file, 'utf8'))
    );
    expect(named).toEqual([]);
  });

  it('C50 has one title in each place', async () => {
    await settings('providers', 'usage');
    expect(titles()).toEqual(['Providers']);
    openTab(texts.tab);
    await expectScreens();
    expect(titles()).toEqual(['Providers']);
    fixture.destroy();

    fetch.mockClear();
    fixture = TestBed.createComponent(PageHost);
    await expectScreens();
    expect(titles()).toEqual([texts.title]);
    expect(root().querySelector('[role="tab"], app-settings-menu, ngx-decaf-harness-settings-page')).toBeNull();
    expect(root().innerHTML).not.toContain('ngx-decaf-harness-providers');
  });
});
