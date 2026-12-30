import { TestBed } from '@angular/core/testing';
import { getNgxToast } from '@decaf-ts/for-angular';
import { HARNESS_PAGE_UPDATES, HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN, HarnessUiApi, type HarnessCostRow, type OrchestrationUsage } from '@decaf-ts/harness-core/ui/common';
import { agentProfileView, createFakeHarnessApi } from '@harness/testing/harness-ui-testing';
import { UsageHeadingHandler } from '../../handlers/heading.handler';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flat, setup, texts } from '../../testing/setup';
import { usageCsv } from '../../helpers/export';
import { lastDays } from '../../helpers/period';
import { USAGE_COST_CLIENT } from '../../transport/cost.client';
import type { HarnessCostClient } from '../../transport/cost-client';
import { DcfHarnessUsageScreensComponent } from './screens.component';

const ROW: HarnessCostRow = {
  id: 'row-0',
  provider: 'openai',
  model: 'gpt-4o',
  inputTokens: 100,
  outputTokens: 20,
  totalCost: 1.5,
  currency: 'USD',
  createdAt: '2026-01-02T03:04:05.000Z',
};

const rowsOf = (count: number, from = 0): HarnessCostRow[] =>
  Array.from({ length: count }, (_, index) => ({ ...ROW, id: `row-${from + index}` }));

const GROUP: HarnessCostRow = { ...ROW, id: undefined, projectId: 'project-1', calls: 3 };

describe('DcfHarnessUsageScreensComponent', () => {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
  let answers: Array<(response: Response) => void>;

  beforeEach(() => {
    answers = [];
    fetch.mockReset().mockImplementation(() => new Promise<Response>((resolve) => answers.push(resolve)));
    vi.stubGlobal('fetch', fetch);
    setup([
      { provide: HARNESS_UI_API_BASE, useValue: 'http://harness.test' },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => 'secret' },
    ]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function mount(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(DcfHarnessUsageScreensComponent);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const until = (check: () => void) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        check();
      });
    return { fixture, root, until };
  }

  const urls = (): string[] => fetch.mock.calls.map(([url]) => String(url));
  const withClient = (client: Partial<HarnessCostClient>): void => {
    TestBed.resetTestingModule();
    setup([{ provide: USAGE_COST_CLIENT, useValue: client }]);
  };

  it('C41 says that it is reading and that it failed, and Retry reads both again', async () => {
    const { root, until } = mount();
    expect(root.querySelector('[data-testid="settings-card-loading"]')).not.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
    answers[0](new Response('{}', { status: 500 }));
    answers[1](new Response('{}', { status: 500 }));
    await until(() => expect(root.querySelectorAll('[role="alert"]')).toHaveLength(1));
    expect(flat(root.querySelector('[role="alert"]'))).toContain(texts.error);
    expect(root.querySelector('[data-testid="settings-card-loading"]')).toBeNull();
    expect(root.querySelector('[data-slot="empty"]')).toBeNull();
    (root.querySelector('[data-testid="settings-card-retry"] button') as HTMLButtonElement).click();
    await until(() => expect(fetch).toHaveBeenCalledTimes(4));
    expect(root.querySelector('[data-testid="settings-card-loading"]')).not.toBeNull();
    expect(urls().every((url) => !/\/ai\/cost\?/.test(url))).toBe(true);
  });

  it('says that there are no calls once it knows, reading the sums and the first page of calls', async () => {
    const { root, until } = mount();
    const range = lastDays(92);
    const [groups, page] = answers;
    groups(new Response(JSON.stringify({ groups: [] })));
    page(new Response(JSON.stringify({ rows: [], total: 0 })));
    await until(() => expect(root.querySelector('[data-slot="empty"]')).not.toBeNull());
    expect(root.querySelectorAll('[data-slot="empty"]')).toHaveLength(1);
    expect(root.querySelector('[data-testid="usage-cost-empty"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="usage-cost-tiles"]')).toBeNull();
    expect(root.querySelector('ngx-decaf-harness-usage-summary')).toBeNull();
    expect(urls()).toEqual([
      `http://harness.test/ai/cost/groups?from=${range.from}&to=${range.to}`,
      `http://harness.test/ai/cost/page?from=${range.from}&to=${range.to}&page=1&limit=50`,
    ]);
    expect(urls().some((url) => /\/ai\/cost\?/.test(url))).toBe(false);
    expect(fetch.mock.calls[0][1].headers).toMatchObject({ Authorization: 'Bearer secret' });
  });

  it('takes another client', () => {
    const client: HarnessCostClient = {
      list: vi.fn(async (): Promise<HarnessCostRow[]> => []),
      groups: vi.fn(async (): Promise<HarnessCostRow[]> => []),
      page: vi.fn(async () => ({ rows: [], total: 0 })),
    };
    withClient(client);
    mount();
    const range = lastDays(92);
    expect(client.groups).toHaveBeenCalledExactlyOnceWith(range);
    expect(client.page).toHaveBeenCalledExactlyOnceWith(range, 1, 50);
    expect(client.list).not.toHaveBeenCalled();
  });

  it('Show more reads the next page, never repeats a row already there, and a failed page keeps the rows', async () => {
    fetch.mockReset().mockImplementation(async (url) => {
      const target = new URL(String(url));
      const page = Number(target.searchParams.get('page') ?? 1);
      if (target.pathname.endsWith('/groups')) return new Response(JSON.stringify({ groups: [GROUP] }));
      if (page === 1) return new Response(JSON.stringify({ rows: rowsOf(50), total: 100 }));
      if (page === 2) {
        // A full page with row-49, already on screen, at its head.
        return new Response(JSON.stringify({ rows: [{ ...ROW, id: 'row-49' }, ...rowsOf(49, 50)], total: 100 }));
      }
      return new Response(JSON.stringify({ rows: rowsOf(1, 99), total: 100 }));
    });
    const { fixture, root, until } = mount();
    const tableRows = (): NodeListOf<Element> =>
      root.querySelectorAll('ngx-decaf-harness-usage-summary tbody tr');
    const more = (): HTMLButtonElement =>
      root.querySelector('[data-testid="usage-summary-more"] button') as HTMLButtonElement;
    await until(() => expect(tableRows()).toHaveLength(50));
    expect(flat(root.querySelector('[data-testid="usage-summary-calls"]'))).toContain('100');

    // The page fails once: the rows stay and the summary says why.
    fetch.mockImplementationOnce(async () => new Response('{}', { status: 500 }));
    more().click();
    await until(() =>
      expect(flat(root.querySelector('[data-testid="usage-summary-more-error"]'))).toBe(texts.moreError)
    );
    expect(tableRows()).toHaveLength(50);

    // The next press asks the same page again: row-49 is already there and is not repeated.
    more().click();
    await until(() => expect(tableRows()).toHaveLength(99));
    fixture.detectChanges();
    expect(flat(root.querySelector('[data-testid="usage-summary-more-error"]'))).toBe('');
    expect(urls().filter((url) => url.includes('/ai/cost/page') && url.includes('page=2'))).toHaveLength(2);
    expect(flat(root.querySelector('[data-testid="usage-summary-calls"]'))).toContain('100');

    // One call is left: the next press asks page 3 and Show more goes away at the total.
    more().click();
    await until(() => expect(tableRows()).toHaveLength(100));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="usage-summary-more"]')).toBeNull();
  });

  it('takes Show more away when a call recorded meanwhile moves the pages and nothing is left to read', async () => {
    fetch.mockReset().mockImplementation(async (url) => {
      const target = new URL(String(url));
      const page = Number(target.searchParams.get('page') ?? 1);
      if (target.pathname.endsWith('/groups')) return new Response(JSON.stringify({ groups: [GROUP] }));
      if (page === 1) return new Response(JSON.stringify({ rows: rowsOf(50), total: 52 }));
      return new Response(
        JSON.stringify({
          rows: [{ ...ROW, id: 'row-49' }, { ...ROW, id: 'new-1' }, { ...ROW, id: 'new-2' }],
          total: 53,
        })
      );
    });
    const { fixture, root, until } = mount();
    const tableRows = (): NodeListOf<Element> =>
      root.querySelectorAll('ngx-decaf-harness-usage-summary tbody tr');
    await until(() => expect(tableRows()).toHaveLength(50));
    (root.querySelector('[data-testid="usage-summary-more"] button') as HTMLButtonElement).click();
    await until(() => expect(tableRows()).toHaveLength(52));
    fixture.detectChanges();
    // row-49 was already there and is not repeated; the last page was short, so nothing is left to read.
    expect(tableRows()).toHaveLength(52);
    expect(root.querySelector('[data-testid="usage-summary-more"]')).toBeNull();
    expect(urls().filter((url) => url.includes('/ai/cost/page') && url.includes('page=2'))).toHaveLength(1);
  });

  it('the export reads every call once when pressed, off while it reads, and a failure is a toast', async () => {
    let finish: (rows: HarnessCostRow[]) => void = () => undefined;
    const list = vi.fn((): Promise<HarnessCostRow[]> => new Promise((resolve) => (finish = resolve)));
    const client = {
      groups: vi.fn(async (): Promise<HarnessCostRow[]> => [GROUP]),
      page: vi.fn(async () => ({ rows: rowsOf(1), total: 1 })),
      list,
    };
    withClient(client);
    const { fixture, root, until } = mount();
    await until(() => expect(root.querySelector('[data-testid="usage-cost-row-project-1-openai-gpt-4o"]')).not.toBeNull());
    const files: Blob[] = [];
    vi.stubGlobal('URL', { ...URL, createObjectURL: (blob: Blob) => (files.push(blob), 'blob:x'), revokeObjectURL: () => undefined });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const screen = fixture.componentInstance;

    expect(list).not.toHaveBeenCalled();
    screen.exportRows('csv');
    screen.exportRows('json');
    expect(list).toHaveBeenCalledTimes(1);
    finish(rowsOf(2));
    await until(() => expect(files).toHaveLength(1));
    expect(files[0].size).toBe(new Blob([usageCsv(rowsOf(2))]).size);

    screen.exportRows('json');
    expect(list).toHaveBeenCalledTimes(2);
    finish(rowsOf(2));
    await until(() => expect(files).toHaveLength(2));

    const error = vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
    list.mockRejectedValueOnce(new Error('offline'));
    screen.exportRows('csv');
    await until(() => expect(error).toHaveBeenCalledWith(texts.exportError));
    expect(files).toHaveLength(2);
  });

  it('with no orchestration it reads nothing', async () => {
    const api = createFakeHarnessApi();
    TestBed.resetTestingModule();
    setup([
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_PAGE_UPDATES, useValue: { observe: () => () => undefined } },
    ]);
    const { root, until } = mount({ workspaceId: 'ws-1', sessionId: null });
    await until(() => expect(root.querySelector('[data-testid="usage-orchestration-empty"]')).not.toBeNull());
    expect(flat(root.querySelector('[data-testid="usage-orchestration-empty"]'))).toContain(texts.orchestration.empty);
    expect(api.boardUsage).not.toHaveBeenCalled();
    expect(api.agents).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(root.querySelector('ngx-decaf-harness-usage-summary')).toBeNull();
  });

  it('as a view it asks only for its orchestration', async () => {
    const api = createFakeHarnessApi();
    const usage: OrchestrationUsage = {
      rows: [{ ...ROW, id: undefined, taskId: 'task-1', agentId: 'a1', calls: 2 }],
      tasks: [{ taskId: 'task-1', title: 'Build the page', status: 'in_progress', reports: 1, rounds: 0 }],
      finished: 0,
    };
    api.boardUsage.mockReturnValue(of(usage));
    api.agents.mockReturnValue(of([agentProfileView({ id: 'a1', name: 'Arquiteto' })]));
    TestBed.resetTestingModule();
    setup([
      { provide: HarnessUiApi, useValue: api },
      { provide: HARNESS_PAGE_UPDATES, useValue: { observe: () => () => undefined } },
    ]);
    const { fixture, root, until } = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await until(() => expect(root.querySelector('[data-testid="usage-orchestration-tasks"]')).not.toBeNull());
    fixture.detectChanges();
    expect(api.boardUsage).toHaveBeenCalledExactlyOnceWith('s-1');
    expect(api.agents).toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(root.querySelector('ngx-decaf-harness-usage-summary')).toBeNull();
    expect(root.querySelector('[data-testid="usage-cost-today"]')).toBeNull();
    expect(root.querySelector('[data-testid="usage-cost-per-finished"]')).not.toBeNull();
    expect(flat(root.querySelector('[data-testid="usage-orchestration-agents"]'))).toContain('Arquiteto');
    expect(UsageHeadingHandler.screens()).not.toContain(fixture.componentInstance);
  });

  it('counts the days by the local date, today included', () => {
    expect(lastDays(92, new Date(2026, 11, 23, 23, 30))).toEqual({ from: '2026-09-23', to: '2026-12-23' });
    expect(lastDays(1, new Date(2026, 0, 1, 0, 5))).toEqual({ from: '2026-01-01', to: '2026-01-01' });
  });
});
