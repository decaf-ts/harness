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
import { usageCsv, usageJson } from './helpers/export';
import { lastDays } from './helpers/period';
import { UsageHeadingHandler } from './handlers/heading.handler';
import { UsageLayoutModel } from './layout/SettingsLayoutModel';
import { UsagePlugin } from './plugin';
import { en, flat, setup } from './testing/setup';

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
  const fixtures: ComponentFixture<unknown>[] = [];

  beforeEach(() => {
    statuses = ['providers', 'usage'].map((id) => ({ id, name: `@decaf-ts/harness-${id}`, enabled: true }));
    // The notices service reads which plugins are on with `fetch`; the rest is the usage: its sums, a page and the export.
    const answer = (url: string, groups: unknown[], rows: unknown[], total: number): unknown => {
      if (url.endsWith('/plugins')) return statuses;
      if (url.includes('/ai/cost/groups')) return { groups };
      if (url.includes('/ai/cost/page')) return { rows, total };
      return rows;
    };
    fetch.mockReset().mockImplementation(async (url) =>
      new Response(JSON.stringify(answer(String(url), [{ ...ROW, calls: 1 }], [ROW], 1)))
    );
    vi.stubGlobal('fetch', fetch);
    setup([
      provideRouter([
        { path: 'usage', canActivate: [usageGuard], component: PageHost },
        { path: '**', component: HomeHost },
      ]),
      provideHarnessPlugins([new UsagePlugin()], true),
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
    for (const mounted of fixtures.splice(0)) {
      mounted.destroy();
      mounted.nativeElement.remove();
    }
    UsageHeadingHandler.screens.set([]);
    UsageHeadingHandler.buttons.set([]);
    setActivePlugins(null);
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const rootOf = (target: ComponentFixture<unknown>): HTMLElement => target.nativeElement as HTMLElement;
  const until = (target: ComponentFixture<unknown>, check: () => void): Promise<void> =>
    vi.waitFor(() => {
      target.detectChanges();
      check();
    }, 4000);
  const turn = (...ids: string[]): void => {
    setActivePlugins(ids);
    TestBed.tick();
  };
  const costs = (): string[] => fetch.mock.calls.map(([url]) => url).filter((url) => url.includes('/ai/cost'));
  const titles = (target: ComponentFixture<unknown>): string[] =>
    [...rootOf(target).querySelectorAll('h1, [role="heading"][aria-level="1"]')].map(flat);
  const cardTitles = (target: ComponentFixture<unknown>): string[] =>
    [...rootOf(target).querySelectorAll('[data-testid="settings-card-title"]')].map(flat);
  const exportButton = (target: ComponentFixture<unknown>, key: 'exportCsv' | 'exportJson'): HTMLButtonElement | undefined =>
    [...rootOf(target).querySelectorAll('button')].find((button) => flat(button) === en.harness.ai.usage[key]) as
      | HTMLButtonElement
      | undefined;

  function keep(target: ComponentFixture<unknown>): ComponentFixture<unknown> {
    document.body.appendChild(target.nativeElement);
    fixtures.push(target);
    return target;
  }
  const mountSection = (): ComponentFixture<unknown> => {
    const target = keep(TestBed.createComponent(DcfRendererComponent));
    target.componentRef.setInput('model', new UsageLayoutModel());
    return target;
  };
  const mountPage = (): ComponentFixture<unknown> => keep(TestBed.createComponent(PageHost));
  const dispose = (target: ComponentFixture<unknown>): void => {
    const index = fixtures.indexOf(target);
    if (index >= 0) fixtures.splice(index, 1);
    target.destroy();
    target.nativeElement.remove();
  };

  /** Both screens, in their order, with the call. */
  const groupsUrl = (): string => {
    const { from, to } = lastDays(92);
    return `http://harness.test/ai/cost/groups?from=${from}&to=${to}`;
  };
  const pageUrl = (page = 1): string => {
    const { from, to } = lastDays(92);
    return `http://harness.test/ai/cost/page?from=${from}&to=${to}&page=${page}&limit=50`;
  };
  const listUrl = (): string => {
    const { from, to } = lastDays(92);
    return `http://harness.test/ai/cost?from=${from}&to=${to}`;
  };
  const namesUrl = (): string => {
    const { from, to } = lastDays(92);
    return `http://harness.test/ai/cost/names?from=${from}&to=${to}`;
  };
  const readUrls = (): string[] => [groupsUrl(), pageUrl(), namesUrl()];
  async function expectScreens(target: ComponentFixture<unknown>): Promise<void> {
    const root = rootOf(target);
    await until(target, () => {
      expect(root.querySelector('[data-testid="usage-cost-row-project-1-openai-gpt-4o"]')).not.toBeNull();
      expect(root.querySelectorAll('ngx-decaf-harness-usage-summary tbody tr')).toHaveLength(1);
    });
    expect(root.querySelector('[data-testid="usage-overview"] ngx-decaf-harness-usage-attribution')).not.toBeNull();
    expect(root.querySelector('[data-testid="usage-overview"] ngx-decaf-harness-usage-summary')).not.toBeNull();
  }

  it('is the section usage of the settings, in the data group, drawn by the plugin layout', async () => {
    const entry = settingsEntries([]).find(({ key }) => key === 'usage')!;
    expect(entry).toMatchObject({ plugin: 'usage', group: 'data', order: 10, label: 'settings.menu.usage' });
    turn('usage');
    const section = mountSection();
    await expectScreens(section);
    expect(costs()).toEqual(readUrls());
    expect(titles(section)).toEqual([en.settings.menu.usage]);
    expect(en.settings.menu.usage).toBe('Usage');
    expect(flat(rootOf(section))).toContain(en.harness.ai.usage.subtitle);
  });

  it('draws the two screens in the page', async () => {
    turn('usage');
    const page = mountPage();
    await expectScreens(page);
    expect(costs()).toEqual(readUrls());
    expect(titles(page)).toEqual([en.settings.menu.usage]);
    expect(flat(rootOf(page))).toContain(en.harness.ai.usage.subtitle);
    expect(rootOf(page).querySelectorAll('[role="tab"]')).toHaveLength(5);
    expect(rootOf(page).querySelector('ngx-decaf-harness-settings-page')).toBeNull();
  });

  it('draws the same sequence of settings-card titles in both places', async () => {
    turn('usage');
    const section = mountSection();
    await expectScreens(section);
    const expected = cardTitles(section);
    expect(costs()).toEqual(readUrls());
    expect(expected).toContain(en.harness.ai.usage.overview);
    expect(expected).toContain(en.harness.ai.usage.calls);
    dispose(section);
    fetch.mockClear();
    const page = mountPage();
    await expectScreens(page);
    expect(costs()).toEqual(readUrls());
    expect(cardTitles(page)).toEqual(expected);
  });

  it('keeps the two export buttons off with no calls and on with one, in both places', async () => {
    fetch.mockImplementation(async (url) => {
      const target = String(url);
      const value = target.endsWith('/plugins')
        ? statuses
        : target.includes('/ai/cost/groups')
          ? { groups: [] }
          : target.includes('/ai/cost/page')
            ? { rows: [], total: 0 }
            : [];
      return new Response(JSON.stringify(value));
    });
    turn('usage');
    for (const place of [mountSection, mountPage]) {
      fetch.mockClear();
      const target = place();
      await until(target, () => expect(exportButton(target, 'exportCsv')).toBeTruthy());
      await until(target, () => expect(exportButton(target, 'exportCsv')!.disabled).toBe(true));
      expect(exportButton(target, 'exportJson')!.disabled).toBe(true);
      expect(costs()).toEqual(readUrls());
      dispose(target);
    }
    fetch.mockImplementation(async (url) => {
      const target = String(url);
      const value = target.endsWith('/plugins')
        ? statuses
        : target.includes('/ai/cost/groups')
          ? { groups: [{ ...ROW, calls: 1 }] }
          : target.includes('/ai/cost/page')
            ? { rows: [ROW], total: 1 }
            : [ROW];
      return new Response(JSON.stringify(value));
    });
    for (const place of [mountSection, mountPage]) {
      fetch.mockClear();
      const target = place();
      await expectScreens(target);
      expect(costs()).toEqual(readUrls());
      await until(target, () => expect(exportButton(target, 'exportCsv')!.disabled).toBe(false));
      expect(exportButton(target, 'exportJson')!.disabled).toBe(false);
      dispose(target);
    }
  });

  it('exports CSV and then JSON of every call, read when each button is pressed', async () => {
    turn('usage');
    const page = mountPage();
    await expectScreens(page);
    expect(costs()).toEqual(readUrls());
    const files: [string, Blob][] = [];
    vi.stubGlobal('URL', { ...URL, createObjectURL: (blob: Blob) => (files.push(['', blob]), 'blob:x'), revokeObjectURL: () => undefined });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      files.at(-1)![0] = this.download;
    });
    exportButton(page, 'exportCsv')!.click();
    await until(page, () => expect(files).toHaveLength(1));
    await until(page, () => expect(exportButton(page, 'exportJson')!.disabled).toBe(false));
    exportButton(page, 'exportJson')!.click();
    await until(page, () => expect(files).toHaveLength(2));
    expect(files.map(([name, { type }]) => [name.replace(/^harness-usage-.+\./, ''), type])).toEqual([
      ['csv', 'text/csv;charset=utf-8'],
      ['json', 'application/json;charset=utf-8'],
    ]);
    expect(files.map(([, { size }]) => size)).toEqual([
      new Blob([usageCsv([ROW])]).size,
      new Blob([usageJson([ROW])]).size,
    ]);
    expect(costs()).toEqual([...readUrls(), listUrl(), listUrl()]);
  });

  it('with both places alive, destroying the last one leaves the export of the first working', async () => {
    turn('usage');
    const section = mountSection();
    const page = mountPage();
    await expectScreens(section);
    await expectScreens(page);
    expect(costs()).toEqual([...readUrls(), ...readUrls()]);
    dispose(page);
    const files: Blob[] = [];
    vi.stubGlobal('URL', { ...URL, createObjectURL: (blob: Blob) => (files.push(blob), 'blob:x'), revokeObjectURL: () => undefined });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await until(section, () => expect(exportButton(section, 'exportCsv')!.disabled).toBe(false));
    exportButton(section, 'exportCsv')!.click();
    await until(section, () => expect(files).toHaveLength(1));
    expect(files[0].type).toBe('text/csv;charset=utf-8');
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
