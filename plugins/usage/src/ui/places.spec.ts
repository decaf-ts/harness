/**
 * @module harness-usage/ui/places.spec
 * @summary The places that show the usage, drawn for real: the settings section of the plugin, through the registry of
 * the settings page, and the page of the application, through its route and guard.
 */
import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { DcfRendererComponent, toAngularRoutes } from '@decaf-ts/for-angular';
import { provideHarnessPlugins } from '@decaf-ts/harness-core/ui/shell';
import { getPluginContributions } from '@decaf-ts/ui-decorators/plugin';
import { HARNESS_UI_API_BASE, setActivePlugins } from '@decaf-ts/harness-core/ui/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../../../../src/frontend/src/app/AppRoutes';
import { usageGuard } from '../../../../src/frontend/src/app/guards/usage.guard';
import { UsagePage } from '../../../../src/frontend/src/app/pages/usage/UsagePage';
import { settingsEntries } from '../../../../src/frontend/src/app/pages/settings/plugin-settings.registry';
import { HarnessApiClient } from '../../../../src/frontend/src/app/services/harness-api.client';
import { lastDays } from './helpers/period';
import { UsageLayoutModel } from './layout/SettingsLayoutModel';
import { UsagePlugin } from './plugin';
import { flat, setup, texts } from './testing/setup';

@Component({ imports: [DcfRendererComponent], template: '<ngx-decaf-renderer [model]="layout" />' })
class PageHost {
  readonly layout = new UsagePage();
}

@Component({ template: '' })
class HomeHost {}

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
      provideHarnessPlugins([new UsagePlugin()]),
      { provide: HARNESS_UI_API_BASE, useValue: 'http://harness.test' },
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
  const costs = (): string[] => fetch.mock.calls.map(([url]) => url).filter((url) => url.includes('/ai/cost'));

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

  it('is the section usage of the settings, in the data group, drawn by the plugin layout', async () => {
    const entry = settingsEntries([]).find(({ key }) => key === 'usage')!;
    expect(entry).toMatchObject({ plugin: 'usage', group: 'data', order: 10, label: 'settings.menu.usage' });
    turn('usage');
    fixture = TestBed.createComponent(DcfRendererComponent);
    fixture.componentRef.setInput('model', new UsageLayoutModel());
    document.body.appendChild(fixture.nativeElement);
    await expectScreens();
  });

  it('draws the two screens in the page', async () => {
    turn('usage');
    fixture = TestBed.createComponent(PageHost);
    await expectScreens();
    const title = [...root().querySelectorAll('h1, [role="heading"][aria-level="1"]')].map(flat);
    expect(title).toEqual([texts.title]);
    expect(root().querySelector('[role="tab"], ngx-decaf-harness-settings-page')).toBeNull();
  });

  it('C42 off has no page', async () => {
    statuses[1].enabled = false;
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/usage');
    expect(router.url).toBe('/home');
    const route = toAngularRoutes(AppRoutes).find(({ path }) => path === 'usage')!;
    expect(route.canActivate).toEqual([usageGuard]);
    expect(costs()).toEqual([]);
  });

  it('leaves the page when the plugin is turned off', async () => {
    const router = TestBed.inject(Router);
    turn('providers', 'usage');
    await router.navigateByUrl('/usage');
    expect(router.url).toBe('/usage');
    statuses[1].enabled = false;
    turn('providers');
    await vi.waitFor(() => expect(router.url).toBe('/home'));
  });

  it('is not a tab of the providers settings anymore', () => {
    const slots = new UsagePlugin().panels.flatMap((panel) =>
      (getPluginContributions(panel as never, 'panel') as { slot?: string }[]).map(({ slot }) => slot)
    );
    expect(slots).not.toContain('settings.providers.tab');
    expect(slots).toContain('workspace.info.group');
  });
});
