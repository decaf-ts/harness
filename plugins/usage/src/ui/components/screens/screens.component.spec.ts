import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import { getNgxToast, type DcfButtonComponent } from '@decaf-ts/for-angular';
import {
  HARNESS_PAGE_UPDATES,
  HarnessUiApi,
  type BudgetAlertView,
  type BudgetsView,
  type ChangeRecordView,
  type HarnessCostRow,
  type OrchestrationUsage,
} from '@decaf-ts/harness-core/ui/common';
import { BUDGET_UPDATES } from '@decaf-ts/harness/shared';
import { agentProfileView, budgetView, createFakeHarnessApi, expectNoAxeViolations } from '@harness/testing/harness-ui-testing';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flat, setup, texts } from '../../testing/setup';
import { statementCsv, usageCsv } from '../../helpers/export';
import { dayOf, lastDays, monthOf } from '../../helpers/period';
import { USAGE_COST_CLIENT } from '../../transport/cost.client';
import type {
  HarnessCostAgentLine,
  HarnessCostClient,
  HarnessCostSessionLine,
  HarnessCostStatement,
} from '../../transport/cost-client';
import { USAGE_ACCOUNT_TRANSPORT } from '../../transport/account.client';
import { UsageHeadingHandler } from '../../handlers/heading.handler';
import type { UsageAccount } from '../../../shared/accounts';
import { DcfHarnessUsageScreensComponent } from './screens.component';

// A fixed day in the middle of a month: with the real clock the fixture's "another day this month"
// collapses onto today on the 1st and 2nd, and today's spend would include the older row.
const NOW = new Date(2027, 4, 15, 12, 0, 0);
const TODAY = NOW.toISOString();
const OLD = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - 2, 12).toISOString();
const MONTH_START = dayOf(new Date(NOW.getFullYear(), NOW.getMonth(), 1));
const TODAY_DAY = dayOf(NOW);

const ROW: HarnessCostRow = {
  id: 'row-0',
  projectId: 'p1',
  taskId: 't1',
  agentId: 'a1',
  provider: 'openai',
  model: 'gpt-4o',
  inputTokens: 100,
  outputTokens: 20,
  totalCost: 10,
  currency: 'USD',
  createdAt: TODAY,
};

const rowsOf = (count: number, from = 0): HarnessCostRow[] =>
  Array.from({ length: count }, (_, index) => ({ ...ROW, id: `row-${from + index}` }));

const GROUP: HarnessCostRow = { ...ROW, id: undefined, calls: 3 };

const SESSION_LINE: HarnessCostSessionLine = {
  sessionId: 's-1',
  title: 'Order the report',
  deleted: false,
  workspaceId: 'ws-1',
  projectId: 'p1',
  calls: 3,
  inputTokens: 100,
  outputTokens: 20,
  spend: [{ amount: 10, currency: 'USD' }],
  priceUnknown: false,
  lastAt: Date.now(),
};

const AGENT_LINE: HarnessCostAgentLine = {
  agentId: 'a1',
  name: 'Architect',
  calls: 3,
  inputTokens: 100,
  outputTokens: 20,
  spend: [{ amount: 10, currency: 'USD' }],
  priceUnknown: false,
  finishedTasks: 1,
  costPerFinished: { amount: 10, currency: 'USD' },
  retries: 0,
  retrySpend: [],
};

const NAMES = {
  projects: { p1: { name: 'Apollo' } },
  tasks: { t1: 'Build page' },
  agents: { a1: 'Architect' },
};

const ACCOUNTS: UsageAccount[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    kind: 'key',
    status: 'ok',
    alert: 'normal',
    stale: false,
    windows: [{ kind: 'week', usedPercent: 45, remainingPercent: 55, resetsAt: null }],
    balance: { remaining: 12.5, currency: 'USD' },
  },
  { id: 'anthropic', label: 'Anthropic', kind: 'key', status: 'unauthorized', alert: 'critical', stale: false },
];

function budgetsOf(
  company: Record<string, unknown> = {},
  projects: BudgetsView['projects'] = [],
  alerts: BudgetAlertView[] = []
): BudgetsView {
  return {
    company: budgetView({ limit: 100, spent: 40, currency: 'USD', ...company }),
    projects,
    alerts,
  };
}

const PROJECT_VIEW = {
  projectId: 'p1',
  name: 'Apollo',
  archived: false,
  view: budgetView({ scope: 'project', projectId: 'p1', limit: 100, spent: 90, currency: 'USD', state: 'warning', usageRatio: 0.9 }),
};

function clientOf(overrides: Partial<HarnessCostClient> = {}): HarnessCostClient {
  return {
    groups: vi.fn(async (): Promise<HarnessCostRow[]> => [GROUP]),
    page: vi.fn(async () => ({ rows: [ROW], total: 1 })),
    names: vi.fn(async () => NAMES),
    list: vi.fn(async (): Promise<HarnessCostRow[]> => [ROW]),
    sessions: vi.fn(async () => ({ rows: [], total: 0 })),
    agents: vi.fn(async (): Promise<HarnessCostAgentLine[]> => []),
    statement: vi.fn(async (month: string): Promise<HarnessCostStatement> => ({ month, lines: [], totals: [] })),
    ...overrides,
  };
}

interface MountOptions {
  inputs?: Record<string, unknown>;
  client?: HarnessCostClient;
  budgets?: BudgetsView;
  api?: ReturnType<typeof createFakeHarnessApi>;
  accounts?: UsageAccount[];
  transport?: { account: ReturnType<typeof vi.fn>; accounts: ReturnType<typeof vi.fn> };
  updates?: { observe: ReturnType<typeof vi.fn> };
  providers?: unknown[];
}

describe('DcfHarnessUsageScreensComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    UsageHeadingHandler.screens.set([]);
    UsageHeadingHandler.buttons.set([]);
    document.body.replaceChildren();
  });

  function mount(options: MountOptions = {}) {
    const client = options.client ?? clientOf();
    const changes = vi.fn(() => of({ rows: [], total: 0 }));
    const api =
      options.api ??
      Object.assign(
        createFakeHarnessApi({
          budgets: vi.fn(() => of(options.budgets ?? budgetsOf())),
          updateBudget: vi.fn(() => of(budgetView())),
        }),
        { changes }
      );
    const transport =
      options.transport ??
      ({
        account: vi.fn(async () => null),
        accounts: vi.fn(async () => options.accounts ?? ACCOUNTS),
      } as { account: ReturnType<typeof vi.fn>; accounts: ReturnType<typeof vi.fn> });
    let budgetUpdate: (() => void) | null = null;
    const updates =
      options.updates ??
      ({
        observe: vi.fn((topic: string, _key: string, callback: () => void) => {
          if (topic === BUDGET_UPDATES) budgetUpdate = callback;
          return () => undefined;
        }),
      } as { observe: ReturnType<typeof vi.fn> });
    TestBed.resetTestingModule();
    setup([
      { provide: USAGE_COST_CLIENT, useValue: client },
      { provide: HarnessUiApi, useValue: api },
      { provide: USAGE_ACCOUNT_TRANSPORT, useValue: transport },
      { provide: HARNESS_PAGE_UPDATES, useValue: updates },
      ...((options.providers ?? []) as never[]),
    ]);
    const fixture = TestBed.createComponent(DcfHarnessUsageScreensComponent);
    for (const [key, value] of Object.entries(options.inputs ?? {})) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const until = (check: () => void) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        check();
      }, 4000);
    return {
      fixture,
      root,
      until,
      client,
      api,
      changes,
      transport,
      updates,
      triggerBudget: () => budgetUpdate?.(),
    };
  }

  const byTestId = (root: HTMLElement, id: string): HTMLElement | null =>
    root.querySelector(`[data-testid="${id}"]`);
  const tabs = (root: HTMLElement): HTMLElement[] =>
    [...root.querySelectorAll<HTMLElement>('[role="tab"]')];
  const tab = (root: HTMLElement, label: string): HTMLElement | undefined =>
    tabs(root).find((entry) => flat(entry) === label);
  const typeInto = (root: HTMLElement, testId: string, value: string): void => {
    const host = byTestId(root, testId);
    const input = host?.querySelector<HTMLInputElement>('input') ?? (host as HTMLInputElement | null);
    if (!input) throw new Error(`No input ${testId}`);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const pickSelect = async (fixture: ComponentFixture<unknown>, root: HTMLElement, testId: string, text: string): Promise<void> => {
    const host = byTestId(root, testId);
    const trigger = host?.querySelector<HTMLElement>('[role="combobox"]');
    if (!trigger) throw new Error(`No select ${testId}`);
    trigger.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.querySelectorAll('[role="option"]').length).toBeGreaterThan(0);
    });
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (entry) => flat(entry) === text
    );
    if (!option) throw new Error(`No option ${text}`);
    option.click();
    fixture.detectChanges();
  };
  const money = (value: number, currency = 'USD'): string =>
    new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(value);

  it('C41 says that it is reading and that it failed, and Retry reads both again', async () => {
    let fail = true;
    const client = clientOf({
      groups: vi.fn(async () => {
        if (fail) throw new Error('offline');
        return [GROUP];
      }),
      page: vi.fn(async () => {
        if (fail) throw new Error('offline');
        return { rows: [ROW], total: 1 };
      }),
    });
    const { root, until, api } = mount({ client });
    await until(() => expect(root.querySelectorAll('[role="alert"]')).toHaveLength(1));
    expect(flat(root.querySelector('[role="alert"]'))).toContain(texts.error);
    expect(root.querySelector('[data-testid="settings-card-loading"]')).toBeNull();
    expect(root.querySelector('[data-testid="usage-overview"] [data-slot="empty"]')).toBeNull();
    fail = false;
    const beforeGroups = (client.groups as ReturnType<typeof vi.fn>).mock.calls.length;
    const beforePage = (client.page as ReturnType<typeof vi.fn>).mock.calls.length;
    (root.querySelector('[data-testid="settings-card-retry"] button') as HTMLButtonElement).click();
    await until(() => expect(root.querySelector('[data-testid="usage-cost-row-p1-openai-gpt-4o"]')).not.toBeNull());
    expect((client.groups as ReturnType<typeof vi.fn>).mock.calls.length).toBe(beforeGroups + 1);
    expect((client.page as ReturnType<typeof vi.fn>).mock.calls.length).toBe(beforePage + 1);
    expect(api.budgets).toHaveBeenCalled();
  });

  it('says that there are no calls once it knows, reading the sums and the first page of calls', async () => {
    const client = clientOf({
      groups: vi.fn(async () => []),
      page: vi.fn(async () => ({ rows: [], total: 0 })),
    });
    const { root, until, client: used } = mount({ client, budgets: budgetsOf({ limit: 100, spent: 0 }) });
    await until(() => expect(root.querySelector('[data-testid="usage-overview"] [data-slot="empty"]')).not.toBeNull());
    expect(root.querySelectorAll('[data-testid="usage-overview"] [data-slot="empty"]')).toHaveLength(1);
    expect(root.querySelector('[data-testid="usage-cost-empty"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="usage-cost-tiles"]')).toBeNull();
    expect(root.querySelector('[data-testid="usage-overview"] ngx-decaf-harness-usage-summary')).toBeNull();
    const range = lastDays(92);
    expect(used.groups).toHaveBeenCalledWith(range);
    expect(used.page).toHaveBeenCalledWith(range, 1, 50);
    expect(used.names).toHaveBeenCalledWith(range);
    expect(used.list).not.toHaveBeenCalled();
  });

  it('takes another client', () => {
    const client = clientOf();
    mount({ client });
    const range = lastDays(92);
    expect(client.groups).toHaveBeenCalledExactlyOnceWith(range);
    expect(client.page).toHaveBeenCalledExactlyOnceWith(range, 1, 50);
    expect(client.names).toHaveBeenCalledExactlyOnceWith(range);
    expect(client.list).not.toHaveBeenCalled();
  });

  it('Show more reads the next page, never repeats a row already there, and a failed page keeps the rows', async () => {
    let failMore = false;
    const client = clientOf({
      page: vi.fn(async (_range, page = 1) => {
        if (page === 1) return { rows: rowsOf(50), total: 100 };
        if (failMore) {
          failMore = false;
          throw new Error('offline');
        }
        if (page === 2) return { rows: [{ ...ROW, id: 'row-49' }, ...rowsOf(49, 50)], total: 100 };
        return { rows: rowsOf(1, 99), total: 100 };
      }),
    });
    const { fixture, root, until } = mount({ client });
    const tableRows = (): NodeListOf<Element> =>
      root.querySelectorAll('ngx-decaf-harness-usage-summary tbody tr');
    const more = (): HTMLButtonElement =>
      root.querySelector('[data-testid="usage-summary-more"] button') as HTMLButtonElement;
    await until(() => expect(tableRows()).toHaveLength(50));
    expect(flat(root.querySelector('[data-testid="usage-summary-calls"]'))).toContain('100');

    failMore = true;
    more().click();
    await until(() =>
      expect(flat(root.querySelector('[data-testid="usage-summary-more-error"]'))).toBe(texts.moreError)
    );
    expect(tableRows()).toHaveLength(50);

    more().click();
    await until(() => expect(tableRows()).toHaveLength(99));
    fixture.detectChanges();
    expect(flat(root.querySelector('[data-testid="usage-summary-more-error"]'))).toBe('');
    expect((client.page as ReturnType<typeof vi.fn>).mock.calls.filter(([, page]) => page === 2)).toHaveLength(2);
    expect(flat(root.querySelector('[data-testid="usage-summary-calls"]'))).toContain('100');

    more().click();
    await until(() => expect(tableRows()).toHaveLength(100));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="usage-summary-more"]')).toBeNull();
  });

  it('takes Show more away when a call recorded meanwhile moves the pages and nothing is left to read', async () => {
    const client = clientOf({
      page: vi.fn(async (_range, page = 1) =>
        page === 1
          ? { rows: rowsOf(50), total: 52 }
          : { rows: [{ ...ROW, id: 'row-49' }, { ...ROW, id: 'new-1' }, { ...ROW, id: 'new-2' }], total: 53 }
      ),
    });
    const { fixture, root, until } = mount({ client });
    const tableRows = (): NodeListOf<Element> =>
      root.querySelectorAll('ngx-decaf-harness-usage-summary tbody tr');
    await until(() => expect(tableRows()).toHaveLength(50));
    (root.querySelector('[data-testid="usage-summary-more"] button') as HTMLButtonElement).click();
    await until(() => expect(tableRows()).toHaveLength(52));
    fixture.detectChanges();
    expect(tableRows()).toHaveLength(52);
    expect(root.querySelector('[data-testid="usage-summary-more"]')).toBeNull();
    expect((client.page as ReturnType<typeof vi.fn>).mock.calls.filter(([, page]) => page === 2)).toHaveLength(1);
  });

  it('the export reads every call once when pressed, off while it reads, and a failure is a toast', async () => {
    let finish: (rows: HarnessCostRow[]) => void = () => undefined;
    const list = vi.fn((): Promise<HarnessCostRow[]> => new Promise((resolve) => (finish = resolve)));
    const client = clientOf({ list });
    const { fixture, root, until } = mount({ client });
    await until(() => expect(root.querySelector('[data-testid="usage-cost-row-p1-openai-gpt-4o"]')).not.toBeNull());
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
    expect(files[0].size).toBe(new Blob([usageCsv(rowsOf(2), NAMES)]).size);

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
    const { root, until } = mount({ inputs: { workspaceId: 'ws-1', sessionId: null }, api, client: clientOf() });
    await until(() => expect(root.querySelector('[data-testid="usage-orchestration-empty"]')).not.toBeNull());
    expect(flat(root.querySelector('[data-testid="usage-orchestration-empty"]'))).toContain(texts.orchestration.empty);
    expect(api.boardUsage).not.toHaveBeenCalled();
    expect(api.agents).not.toHaveBeenCalled();
    expect(root.querySelector('ngx-decaf-harness-usage-summary')).toBeNull();
  });

  it('as a view it asks only for its orchestration', async () => {
    const usage: OrchestrationUsage = {
      rows: [{ ...ROW, id: undefined, taskId: 'task-1', agentId: 'a1', calls: 2 }],
      tasks: [{ taskId: 'task-1', title: 'Build the page', status: 'in_progress', reports: 1, rounds: 0 }],
      finished: 0,
    };
    const api = createFakeHarnessApi({
      boardUsage: vi.fn(() => of(usage)),
      agents: vi.fn(() => of([agentProfileView({ id: 'a1', name: 'Arquiteto' })])),
    });
    const { fixture, root, until, client } = mount({ inputs: { workspaceId: 'ws-1', sessionId: 's-1' }, api });
    await until(() => expect(root.querySelector('[data-testid="usage-orchestration-tasks"]')).not.toBeNull());
    fixture.detectChanges();
    expect(api.boardUsage).toHaveBeenCalledExactlyOnceWith('s-1');
    expect(api.agents).toHaveBeenCalled();
    expect(client.groups).not.toHaveBeenCalled();
    expect(root.querySelector('ngx-decaf-harness-usage-summary')).toBeNull();
    expect(root.querySelector('[data-testid="usage-cost-today"]')).toBeNull();
    expect(root.querySelector('[data-testid="usage-cost-per-finished"]')).not.toBeNull();
    expect(flat(root.querySelector('[data-testid="usage-orchestration-agents"]'))).toContain('Arquiteto');
  });

  it('counts the days by the local date, today included', () => {
    expect(lastDays(92, new Date(2026, 11, 23, 23, 30))).toEqual({ from: '2026-09-23', to: '2026-12-23' });
    expect(lastDays(1, new Date(2026, 0, 1, 0, 5))).toEqual({ from: '2026-01-01', to: '2026-01-01' });
  });

  it('the tabs are in order and the address keeps the open one', async () => {
    @Component({
      imports: [DcfHarnessUsageScreensComponent],
      template: '<ngx-decaf-harness-usage-screens [routed]="true" />',
    })
    class ScreensHost {}
    @Component({ imports: [RouterOutlet], template: '<router-outlet />' })
    class RouteHost {}
    const api = Object.assign(
      createFakeHarnessApi({ budgets: vi.fn(() => of(budgetsOf())) }),
      { changes: vi.fn(() => of({ rows: [], total: 0 })) }
    );
    TestBed.resetTestingModule();
    setup([
      provideRouter([{ path: 'usage', component: ScreensHost }]),
      { provide: USAGE_COST_CLIENT, useValue: clientOf() },
      { provide: USAGE_ACCOUNT_TRANSPORT, useValue: { account: vi.fn(async () => null), accounts: vi.fn(async () => ACCOUNTS) } },
      { provide: HARNESS_PAGE_UPDATES, useValue: { observe: vi.fn(() => () => undefined) } },
      { provide: HarnessUiApi, useValue: api },
    ]);
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(RouteHost);
    document.body.appendChild(fixture.nativeElement);
    await router.navigateByUrl('/usage');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(tabs(fixture.nativeElement as HTMLElement).map(flat)).toEqual([
        texts.view.overview,
        texts.view.sessions,
        texts.view.agents,
        texts.view.budgets,
        texts.view.statement,
      ]);
    });
    const root = fixture.nativeElement as HTMLElement;
    expect(tab(root, texts.view.overview)?.getAttribute('aria-selected')).toBe('true');
    tab(root, texts.view.budgets)!.click();
    await vi.waitFor(() => expect(router.url).toContain('view=budgets'));
    fixture.detectChanges();
    expect(tab(root, texts.view.budgets)?.getAttribute('aria-selected')).toBe('true');
    await router.navigateByUrl('/usage?view=budgets');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(tab(root, texts.view.budgets)?.getAttribute('aria-selected')).toBe('true');
    });
    fixture.destroy();
    document.body.replaceChildren();
    const second = TestBed.createComponent(RouteHost);
    document.body.appendChild(second.nativeElement);
    await router.navigateByUrl('/usage?view=budgets');
    await vi.waitFor(() => {
      second.detectChanges();
      expect(tab(second.nativeElement as HTMLElement, texts.view.budgets)?.getAttribute('aria-selected')).toBe('true');
    });
  });

  it('in the settings the address is not touched', async () => {
    @Component({ template: '' })
    class EmptyHost {}
    const { fixture: f, root, until } = mount({ providers: [provideRouter([{ path: 'usage', component: EmptyHost }])] });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/usage?view=budgets');
    f.detectChanges();
    const navigate = vi.spyOn(router, 'navigate');
    await until(() => expect(tabs(root)).toHaveLength(5));
    expect(tab(root, texts.view.overview)?.getAttribute('aria-selected')).toBe('true');
    tab(root, texts.view.budgets)!.click();
    await until(() => expect(byTestId(root, 'usage-budget-limits')).not.toBeNull());
    expect(navigate).not.toHaveBeenCalled();
    expect(router.url).toBe('/usage?view=budgets');
    expect(tab(root, texts.view.budgets)?.getAttribute('aria-selected')).toBe('true');
  });

  it('the budget, its line, its rules and the limits of the providers have real numbers', async () => {
    const budgets = budgetsOf({
      limit: 100,
      spent: 40,
      daily: 20,
      perTask: 5,
      perRun: 2,
      askAbove: 1,
      currency: 'USD',
      onCap: 'ask',
      cheaperAtAlert: true,
      warningThreshold: 0.8,
      providerCaps: { openai: 50 },
      agentCaps: { a1: 30 },
      providerUsage: [{ provider: 'openai', cap: 50, spent: 10, currency: 'USD', usageRatio: 0.2, state: 'ok' }],
      agentUsage: [{ agentId: 'a1', cap: 30, spent: 12, state: 'ok' }],
    }, [PROJECT_VIEW]);
    const { root, until } = mount({ budgets });
    await until(() => expect(byTestId(root, 'usage-cost-budget')).not.toBeNull());
    await until(() => expect(byTestId(root, 'usage-cost-provider-limits')).not.toBeNull());
    const budget = byTestId(root, 'usage-cost-budget')!;
    expect(flat(budget)).toContain(money(40));
    expect(flat(budget)).toContain(money(100));
    expect(flat(budget)).toContain('80%');
    expect(flat(byTestId(root, 'usage-guardrail-ask-first'))).toContain(money(1));
    expect(flat(byTestId(root, 'usage-guardrail-ask-first'))).toContain(texts.on);
    expect(flat(byTestId(root, 'usage-guardrail-hard-stop'))).toContain(texts.off);
    expect(flat(byTestId(root, 'usage-guardrail-fallback'))).toContain(texts.on);
    const limits = byTestId(root, 'usage-cost-provider-limits')!;
    expect(flat(limits)).toContain('OpenAI · Week');
    expect(flat(limits)).toContain('45%');
    expect(flat(limits)).toContain('12.5');
    expect(flat(limits)).not.toContain('Anthropic');
    // The project of the tree carries its limit.
    expect(root.querySelector('[data-testid="usage-cost-limit-p1"]')).not.toBeNull();
    const mt = byTestId(root, 'usage-cost-mtd')!;
    expect(flat(mt)).toContain(money(100));
  });

  it('projects, tasks and agents have their names, and one that is gone its id', async () => {
    const gone: HarnessCostRow = {
      ...GROUP,
      projectId: 'p-gone',
      taskId: 't-gone',
      agentId: 'a-gone',
      calls: 1,
    };
    const rows = [GROUP, gone];
    const client = clientOf({
      groups: vi.fn(async () => rows),
      page: vi.fn(async () => ({ rows: [{ ...ROW, projectId: 'p-gone', taskId: 't-gone', agentId: 'a-gone' }], total: 1 })),
    });
    const { root, until } = mount({ client });
    await until(() => expect(flat(root)).toContain('Apollo'));
    expect(flat(root)).toContain('Build page');
    expect(flat(root)).toContain('Architect');
    expect(flat(root)).toContain('p-gone');
    expect(flat(root)).toContain('t-gone');
    expect(flat(root)).toContain('a-gone');
  });

  it('the period and the provider read again, and month and day stay', async () => {
    const todayGroup: HarnessCostRow = { ...GROUP, totalCost: 10, createdAt: TODAY };
    const oldGroup: HarnessCostRow = { ...GROUP, totalCost: 4, createdAt: OLD, provider: 'anthropic' };
    const monthOld: HarnessCostRow = { ...GROUP, totalCost: 5, createdAt: OLD };
    let period = 92;
    const groups = vi.fn(async (range: { from: string; to: string }) => {
      if (range.from === MONTH_START && range.to === TODAY_DAY) return [todayGroup, monthOld];
      if (period === 7) return [oldGroup];
      return [todayGroup, monthOld];
    });
    const client = clientOf({ groups });
    const { fixture, root, until } = mount({ client, budgets: budgetsOf({ limit: 100, spent: 15 }) });
    await until(() => expect(flat(byTestId(root, 'usage-cost-today')!)).toContain(money(10)));
    expect(flat(byTestId(root, 'usage-cost-mtd')!)).toContain(money(15));
    period = 7;
    await pickSelect(fixture, root, 'usage-period', texts.period.days.replace('{days}', '7'));
    await until(() => expect(groups).toHaveBeenCalledWith(lastDays(7)));
    await until(() => expect(groups).toHaveBeenCalledWith({ from: MONTH_START, to: TODAY_DAY }));
    await until(() => expect(flat(byTestId(root, 'usage-cost-today')!)).toContain(money(10)));
    expect(flat(byTestId(root, 'usage-cost-mtd')!)).toContain(money(15));
    const beforeProvider = groups.mock.calls.length;
    await pickSelect(fixture, root, 'usage-provider', 'anthropic');
    await until(() => expect(groups.mock.calls.length).toBeGreaterThan(beforeProvider));
    await until(() => expect(flat(byTestId(root, 'usage-cost-today')!)).toContain(money(10)));
    expect(flat(byTestId(root, 'usage-cost-mtd')!)).toContain(money(15));
  });

  it('a failure of the names leaves the ids', async () => {
    const gone: HarnessCostRow = { ...GROUP, projectId: 'p-gone', taskId: 't-gone', agentId: 'a-gone' };
    const client = clientOf({
      groups: vi.fn(async () => [gone]),
      names: vi.fn(async () => {
        throw new Error('offline');
      }),
    });
    const { root, until } = mount({ client });
    await until(() => expect(flat(root)).toContain('p-gone'));
    expect(flat(root)).toContain('t-gone');
    expect(flat(root)).toContain('a-gone');
  });

  it('the worst alert is over the tabs and leads to the budgets', async () => {
    const warning: BudgetAlertView = {
      scope: 'company',
      name: '',
      limit: 'limit',
      label: '',
      spent: 80,
      cap: 100,
      currency: 'USD',
      state: 'warning',
    };
    const stop: BudgetAlertView = {
      scope: 'project',
      projectId: 'p1',
      name: 'Apollo',
      limit: 'limit',
      label: '',
      spent: 100,
      cap: 100,
      currency: 'USD',
      state: 'hard-stop',
    };
    const { root, until } = mount({ budgets: budgetsOf({ limit: 100, spent: 80 }, [PROJECT_VIEW], [warning, stop]) });
    await until(() => expect(byTestId(root, 'usage-budget-alert')).not.toBeNull());
    const alert = byTestId(root, 'usage-budget-alert')!;
    expect(flat(alert)).toContain('Apollo');
    expect(flat(alert)).toContain(texts.alert.more.replace('{count}', '1'));
    expect(alert.querySelector('[role="alert"]')).not.toBeNull();
    expect(alert.innerHTML).toContain('danger');
    expect(alert.compareDocumentPosition(root.querySelector('[role="tablist"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    (byTestId(root, 'usage-budget-alert-see') as HTMLElement).click();
    await until(() => expect(tab(root, texts.view.budgets)?.getAttribute('aria-selected')).toBe('true'));
  });

  it('changes the limits of a project and sends null for an empty field', async () => {
    const update = vi.fn((body: unknown) => { void body; return of(budgetView()); });
    const api = Object.assign(
      createFakeHarnessApi({ budgets: vi.fn(() => of(budgetsOf({}, [PROJECT_VIEW]))), updateBudget: update }),
      { changes: vi.fn(() => of({ rows: [], total: 0 })) }
    );
    const { fixture, root, until } = mount({ api });
    await until(() => expect(byTestId(root, 'usage-budget-limits')).not.toBeNull());
    tab(root, texts.view.budgets)!.click();
    await until(() => expect(byTestId(root, 'usage-budget-scope')).not.toBeNull());
    await pickSelect(fixture, root, 'usage-budget-scope', 'Apollo');
    await until(() => expect(flat(byTestId(root, 'usage-budget-month')!)).toContain(money(90)));
    (byTestId(root, 'usage-budget-change') as HTMLElement).click();
    await until(() => expect(root.querySelector('[role="dialog"]')).not.toBeNull());
    typeInto(root, 'usage-budget-limit', '');
    fixture.detectChanges();
    const save = root.querySelector('[data-testid="usage-budget-save"] button') as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    save.click();
    await until(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0][0]).toEqual({ scope: 'project', projectId: 'p1', limit: null, currency: 'USD' });
  });

  it('sends only the fields that changed', async () => {
    const update = vi.fn((body: unknown) => { void body; return of(budgetView()); });
    const budgets = budgetsOf({ limit: 100, daily: 20, currency: 'USD' });
    const api = Object.assign(
      createFakeHarnessApi({ budgets: vi.fn(() => of(budgets)), updateBudget: update }),
      { changes: vi.fn(() => of({ rows: [], total: 0 })) }
    );
    const { fixture, root, until } = mount({ api, budgets });
    await until(() => expect(byTestId(root, 'usage-budget-change')).not.toBeNull());
    tab(root, texts.view.budgets)!.click();
    await until(() => expect(byTestId(root, 'usage-budget-limits')).not.toBeNull());
    (byTestId(root, 'usage-budget-change') as HTMLElement).click();
    await until(() => expect(root.querySelector('[role="dialog"]')).not.toBeNull());
    const save = root.querySelector('[data-testid="usage-budget-save"] button') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    typeInto(root, 'usage-budget-daily', '25');
    fixture.detectChanges();
    expect(save.disabled).toBe(false);
    save.click();
    await until(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0][0]).toEqual({ scope: 'company', daily: 25 });
  });

  it('a refusal keeps what was typed', async () => {
    const update = vi.fn((body: unknown) => { void body; return throwError(() => new Error('403: this device may not change limits')); });
    const api = Object.assign(
      createFakeHarnessApi({ budgets: vi.fn(() => of(budgetsOf({ limit: 100 }))), updateBudget: update }),
      { changes: vi.fn(() => of({ rows: [], total: 0 })) }
    );
    const { fixture, root, until } = mount({ api });
    await until(() => expect(byTestId(root, 'usage-budget-change')).not.toBeNull());
    tab(root, texts.view.budgets)!.click();
    await until(() => expect(byTestId(root, 'usage-budget-limits')).not.toBeNull());
    (byTestId(root, 'usage-budget-change') as HTMLElement).click();
    await until(() => expect(root.querySelector('[role="dialog"]')).not.toBeNull());
    typeInto(root, 'usage-budget-limit', '150');
    fixture.detectChanges();
    (root.querySelector('[data-testid="usage-budget-save"] button') as HTMLButtonElement).click();
    await until(() => expect(byTestId(root, 'usage-budget-save-error')).not.toBeNull());
    expect(flat(byTestId(root, 'usage-budget-save-error'))).toContain('403');
    expect(root.querySelector('[role="dialog"]')).not.toBeNull();
    expect(byTestId(root, 'usage-budget-limit')?.querySelector<HTMLInputElement>('input')?.value).toBe('150');
  });

  it('what is not a number sends nothing', async () => {
    const update = vi.fn((body: unknown) => { void body; return of(budgetView()); });
    const api = Object.assign(
      createFakeHarnessApi({ budgets: vi.fn(() => of(budgetsOf({ limit: 100 }))), updateBudget: update }),
      { changes: vi.fn(() => of({ rows: [], total: 0 })) }
    );
    const { fixture, root, until } = mount({ api });
    await until(() => expect(byTestId(root, 'usage-budget-change')).not.toBeNull());
    tab(root, texts.view.budgets)!.click();
    await until(() => expect(byTestId(root, 'usage-budget-limits')).not.toBeNull());
    (byTestId(root, 'usage-budget-change') as HTMLElement).click();
    await until(() => expect(root.querySelector('[role="dialog"]')).not.toBeNull());
    typeInto(root, 'usage-budget-limit', '-5');
    fixture.detectChanges();
    (root.querySelector('[data-testid="usage-budget-save"] button') as HTMLButtonElement).click();
    await until(() => expect(flat(root.querySelector('[role="dialog"]'))).toContain(texts.budget.notNumber));
    expect(update).not.toHaveBeenCalled();
  });

  it('with no call the budgets still work', async () => {
    const client = clientOf({
      groups: vi.fn(async () => []),
      page: vi.fn(async () => ({ rows: [], total: 0 })),
    });
    const { root, until } = mount({ client, budgets: budgetsOf({ limit: 100, spent: 0 }) });
    await until(() => expect(root.querySelector('[data-testid="usage-cost-empty"]')).not.toBeNull());
    expect(tabs(root)).toHaveLength(5);
    tab(root, texts.view.budgets)!.click();
    await until(() => expect(byTestId(root, 'usage-budget-limits')).not.toBeNull());
    expect(flat(byTestId(root, 'usage-budget-month')!)).toContain(money(100));
    expect(byTestId(root, 'usage-budget-change')).not.toBeNull();
  });

  it('a change of the budget reads only the budgets', async () => {
    const { root, until, client, api, transport, triggerBudget } = mount({ budgets: budgetsOf({ limit: 100 }) });
    await until(() => expect(api.budgets).toHaveBeenCalledTimes(1));
    await until(() => expect(byTestId(root, 'usage-cost-budget')).not.toBeNull());
    const counts = {
      groups: (client.groups as ReturnType<typeof vi.fn>).mock.calls.length,
      page: (client.page as ReturnType<typeof vi.fn>).mock.calls.length,
      names: (client.names as ReturnType<typeof vi.fn>).mock.calls.length,
      accounts: transport.accounts.mock.calls.length,
    };
    triggerBudget();
    await until(() => expect(api.budgets).toHaveBeenCalledTimes(2));
    expect((client.groups as ReturnType<typeof vi.fn>).mock.calls.length).toBe(counts.groups);
    expect((client.page as ReturnType<typeof vi.fn>).mock.calls.length).toBe(counts.page);
    expect((client.names as ReturnType<typeof vi.fn>).mock.calls.length).toBe(counts.names);
    expect(transport.accounts.mock.calls.length).toBe(counts.accounts);
  });

  it('a provider filter leaves today and month to date of all providers', async () => {
    const openai: HarnessCostRow = { ...GROUP, provider: 'openai', totalCost: 10, createdAt: TODAY };
    const anthropic: HarnessCostRow = { ...GROUP, provider: 'anthropic', totalCost: 4, createdAt: TODAY };
    const groups = vi.fn(async () => [openai, anthropic]);
    const { fixture, root, until } = mount({ client: clientOf({ groups }), budgets: budgetsOf({ limit: 100, spent: 40 }) });
    await until(() => expect(flat(byTestId(root, 'usage-cost-today')!)).toContain(money(14)));
    const mtdBefore = flat(byTestId(root, 'usage-cost-mtd')!);
    const projectedBefore = flat(byTestId(root, 'usage-cost-projected')!);
    expect(mtdBefore).toContain(money(14));
    await pickSelect(fixture, root, 'usage-provider', 'anthropic');
    await until(() => expect(groups.mock.calls.length).toBeGreaterThan(1));
    await until(() => expect(flat(byTestId(root, 'usage-cost-today')!)).toContain(money(14)));
    expect(flat(byTestId(root, 'usage-cost-mtd')!)).toContain(money(14));
    expect(flat(byTestId(root, 'usage-cost-projected')!)).toBe(projectedBefore);
  });

  it('ask before an expensive request follows askAbove, not the cap action', async () => {
    const stopping = budgetsOf({ limit: 100, spent: 40, askAbove: 1, onCap: 'stop' });
    const first = mount({ budgets: stopping });
    await first.until(() => expect(byTestId(first.root, 'usage-guardrail-ask-first')).not.toBeNull());
    const line = flat(byTestId(first.root, 'usage-guardrail-ask-first'));
    expect(line).toContain(texts.on);
    expect(line).toContain(money(1));
    expect(flat(byTestId(first.root, 'usage-guardrail-hard-stop')!)).toContain(texts.on);
    first.fixture.destroy();
    document.body.replaceChildren();
    const asking = budgetsOf({ limit: 100, spent: 40, onCap: 'ask' });
    const second = mount({ budgets: asking });
    await second.until(() => expect(byTestId(second.root, 'usage-guardrail-hard-stop')).not.toBeNull());
    expect(byTestId(second.root, 'usage-guardrail-ask-first')).toBeNull();
    expect(flat(byTestId(second.root, 'usage-guardrail-hard-stop')!)).toContain(texts.off);
  });

  it('with no limit the overview draws no budget card', async () => {
    const budgets = budgetsOf({ limit: 0, spent: 0 });
    const { root, until } = mount({ budgets });
    await until(() => expect(byTestId(root, 'usage-cost-tiles')).not.toBeNull());
    expect(byTestId(root, 'usage-cost-budget')).toBeNull();
    expect(flat(root)).not.toContain(texts.hardStopAtCap);
  });

  it('a change of the scope during a page read starts the new scope and drops the old answer', async () => {
    const company = new Subject<{ rows: ChangeRecordView[]; total: number }>();
    const project = new Subject<{ rows: ChangeRecordView[]; total: number }>();
    const changes = vi.fn((_kind: string, subject: string) => (subject === 'company' ? company : project));
    const budgets = budgetsOf({ limit: 100 }, [PROJECT_VIEW]);
    const api = Object.assign(createFakeHarnessApi({ budgets: vi.fn(() => of(budgets)) }), { changes });
    const { fixture, root, until } = mount({ api, budgets });
    await until(() => expect(byTestId(root, 'usage-budget-limits')).not.toBeNull());
    tab(root, texts.view.budgets)!.click();
    const record = (id: string): ChangeRecordView => ({
      id,
      at: 1_700_000_000_000,
      by: 'person',
      subject: 'budget',
      subjectId: 'company',
      action: 'update',
      before: { limit: 100 },
      after: { limit: 120 },
    });
    await until(() => expect(changes).toHaveBeenCalledWith('budget', 'company', 1, 10));
    await pickSelect(fixture, root, 'usage-budget-scope', 'Apollo');
    await until(() => expect(changes).toHaveBeenCalledWith('budget', 'p1', 1, 10));
    company.next({ rows: [record('old')], total: 1 });
    project.next({ rows: [record('new')], total: 1 });
    await until(() => expect(byTestId(root, 'usage-budget-change-new')).not.toBeNull());
    expect(byTestId(root, 'usage-budget-change-old')).toBeNull();
    expect(byTestId(root, 'usage-budget-changes-none')).toBeNull();
  });

  it('the changes card says who and what changed, and reads the next page', async () => {
    const first: ChangeRecordView[] = [
      {
        id: 'c1',
        at: 1_700_000_000_000,
        by: 'person',
        subject: 'budget',
        subjectId: 'company',
        action: 'update',
        before: { limit: 100, currency: 'USD' },
        after: { limit: 120, currency: 'USD' },
      },
      {
        id: 'c2',
        at: 1_700_000_100_000,
        by: 'device:Phone',
        subject: 'budget',
        subjectId: 'company',
        action: 'update',
        before: { onCap: 'stop' },
        after: { onCap: 'ask' },
      },
    ];
    const second: ChangeRecordView[] = [
      { id: 'c3', at: 1_700_000_200_000, by: 'robot', subject: 'budget', subjectId: 'company', action: 'update', before: {}, after: { currency: 'EUR' } },
    ];
    const changes = vi.fn((_kind: string, _subject: string, page: number) =>
      of(page === 1 ? { rows: first, total: 3 } : { rows: second, total: 3 })
    );
    const budgets = budgetsOf({ limit: 120, spent: 0 });
    const api = Object.assign(createFakeHarnessApi({ budgets: vi.fn(() => of(budgets)) }), { changes });
    const { fixture, root, until } = mount({ api, budgets });
    await until(() => expect(byTestId(root, 'usage-budget-limits')).not.toBeNull());
    tab(root, texts.view.budgets)!.click();
    await until(() => expect(byTestId(root, 'usage-budget-change-c1')).not.toBeNull());
    const c1 = flat(byTestId(root, 'usage-budget-change-c1'));
    expect(c1).toContain(texts.budget.you);
    expect(c1).toContain(money(100));
    expect(c1).toContain(money(120));
    const c2 = flat(byTestId(root, 'usage-budget-change-c2'));
    expect(c2).toContain(texts.budget.device.replace('{name}', 'Phone'));
    expect(c2).toContain(texts.budget.ask);
    (fixture.componentInstance as unknown as { moreChanges(): void }).moreChanges();
    await until(() => expect(byTestId(root, 'usage-budget-change-c3')).not.toBeNull());
    expect(changes).toHaveBeenCalledWith('budget', 'company', 2, 10);
  });

  it('a change of the currency alone sends the currency with the limit', async () => {
    const update = vi.fn((body: unknown) => { void body; return of(budgetView()); });
    const budgets = budgetsOf({ limit: 100, currency: 'USD' });
    const api = Object.assign(
      createFakeHarnessApi({ budgets: vi.fn(() => of(budgets)), updateBudget: update }),
      { changes: vi.fn(() => of({ rows: [], total: 0 })) }
    );
    const { fixture, root, until } = mount({ api, budgets });
    await until(() => expect(byTestId(root, 'usage-budget-change')).not.toBeNull());
    tab(root, texts.view.budgets)!.click();
    await until(() => expect(byTestId(root, 'usage-budget-limits')).not.toBeNull());
    (byTestId(root, 'usage-budget-change') as HTMLElement).click();
    await until(() => expect(root.querySelector('[role="dialog"]')).not.toBeNull());
    typeInto(root, 'usage-budget-currency', 'EUR');
    fixture.detectChanges();
    (root.querySelector('[data-testid="usage-budget-save"] button') as HTMLButtonElement).click();
    await until(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0][0]).toEqual({ scope: 'company', limit: 100, currency: 'EUR' });
  });

  it('no accessibility violation in each tab and in the window', async () => {
    const budgets = budgetsOf(
      {
        limit: 100,
        spent: 40,
        daily: 20,
        perTask: 5,
        perRun: 2,
        askAbove: 1,
        providerCaps: { openai: 50 },
        agentCaps: { a1: 30 },
        providerUsage: [{ provider: 'openai', cap: 50, spent: 10, currency: 'USD', usageRatio: 0.2, state: 'ok' }],
        agentUsage: [{ agentId: 'a1', cap: 30, spent: 12, state: 'ok' }],
      },
      [PROJECT_VIEW],
      [
        {
          scope: 'project',
          projectId: 'p1',
          name: 'Apollo',
          limit: 'limit',
          label: '',
          spent: 90,
          cap: 100,
          currency: 'USD',
          state: 'warning',
        },
      ]
    );
    const { fixture, root, until } = mount({ budgets });
    await until(() => expect(byTestId(root, 'usage-cost-budget')).not.toBeNull());
    await expectNoAxeViolations(root);
    tab(root, texts.view.budgets)!.click();
    await until(() => expect(byTestId(root, 'usage-budget-providers')).not.toBeNull());
    await expectNoAxeViolations(root);
    (byTestId(root, 'usage-budget-change') as HTMLElement).click();
    await until(() => expect(root.querySelector('[role="dialog"]')).not.toBeNull());
    fixture.detectChanges();
    await expectNoAxeViolations(root);
  });

  it('a tab reads when it is opened, once', async () => {
    const sessions = vi.fn(async () => ({ rows: [SESSION_LINE], total: 1 }));
    const agents = vi.fn(async (): Promise<HarnessCostAgentLine[]> => [AGENT_LINE]);
    const client = clientOf({ sessions, agents });
    const { fixture, root, until } = mount({ client, budgets: budgetsOf({ limit: 100, spent: 15 }) });
    await until(() => expect(byTestId(root, 'usage-overview')).not.toBeNull());
    expect(sessions).not.toHaveBeenCalled();
    expect(agents).not.toHaveBeenCalled();

    tab(root, texts.view.sessions)!.click();
    await until(() => expect(byTestId(root, 'usage-session-row-s-1')).not.toBeNull());
    expect(sessions).toHaveBeenCalledTimes(1);
    expect(sessions).toHaveBeenLastCalledWith(lastDays(92), null, 1, 50);
    expect(agents).not.toHaveBeenCalled();
    await expectNoAxeViolations(root);

    (byTestId(root, 'usage-session-toggle-s-1')!.querySelector('button') as HTMLButtonElement).click();
    await until(() => expect(byTestId(root, 'usage-sessions-calls')).not.toBeNull());
    expect(client.page).toHaveBeenCalledWith(lastDays(92), 1, 50, 's-1');

    tab(root, texts.view.overview)!.click();
    await until(() => expect(byTestId(root, 'usage-overview')).not.toBeNull());
    tab(root, texts.view.sessions)!.click();
    await until(() => expect(byTestId(root, 'usage-session-row-s-1')).not.toBeNull());
    expect(sessions).toHaveBeenCalledTimes(1);

    tab(root, texts.view.agents)!.click();
    await until(() => expect(byTestId(root, 'usage-agent-row-a1')).not.toBeNull());
    expect(agents).toHaveBeenCalledTimes(1);
    expect(agents).toHaveBeenLastCalledWith(lastDays(92));
    await expectNoAxeViolations(root);

    tab(root, texts.view.overview)!.click();
    await until(() => expect(byTestId(root, 'usage-overview')).not.toBeNull());
    await pickSelect(fixture, root, 'usage-period', texts.period.days.replace('{days}', '7'));
    await until(() => expect((client.groups as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(1));

    tab(root, texts.view.sessions)!.click();
    await until(() => expect(sessions).toHaveBeenCalledTimes(2));
    expect(sessions).toHaveBeenLastCalledWith(lastDays(7), null, 1, 50);
    tab(root, texts.view.agents)!.click();
    await until(() => expect(agents).toHaveBeenCalledTimes(2));
    expect(agents).toHaveBeenLastCalledWith(lastDays(7));
  });

  it('the cache tile says money', async () => {
    const cached: HarnessCostRow = { ...GROUP, cacheSaved: 7.5, inputTokens: 100, cacheReadTokens: 100 };
    const client = clientOf({ groups: vi.fn(async () => [cached]) });
    const { root, until } = mount({ client });
    await until(() => expect(byTestId(root, 'usage-cost-cache-savings')).not.toBeNull());
    const tile = byTestId(root, 'usage-cost-cache-savings')!;
    expect(flat(tile)).toContain(money(7.5));
    expect(flat(tile)).toContain(texts.cacheHit.replace('{percent}', '50'));
  });

  it('the export gives the statement while it is open', async () => {
    const month = monthOf(new Date());
    const statement: HarnessCostStatement = {
      month,
      lines: [
        {
          projectId: 'p1',
          name: 'Apollo',
          billingCode: 'B-1',
          currency: 'USD',
          calls: 2,
          inputTokens: 20,
          outputTokens: 2,
          cost: 1.5,
          callsWithoutPrice: 0,
        },
      ],
      totals: [{ currency: 'USD', calls: 2, cost: 1.5, callsWithoutPrice: 0 }],
    };
    const statementMock = vi.fn(async () => statement);
    const client = clientOf({ statement: statementMock });
    const button = { disabled: signal(false) } as unknown as DcfButtonComponent;
    UsageHeadingHandler.buttons.set([button]);
    const { fixture, root, until } = mount({ client });
    await until(() => expect(byTestId(root, 'usage-cost-row-p1-openai-gpt-4o')).not.toBeNull());
    const files: Blob[] = [];
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: (blob: Blob) => (files.push(blob), 'blob:x'),
      revokeObjectURL: () => undefined,
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    tab(root, texts.view.statement)!.click();
    await until(() => expect(statementMock).toHaveBeenCalledWith(month));
    await until(() => expect(byTestId(root, 'usage-summary-statement')).not.toBeNull());
    await until(() => expect(byTestId(root, 'usage-statement-total-USD')).not.toBeNull());
    fixture.detectChanges();
    expect(button.disabled()).toBe(false);
    const screen = fixture.componentInstance;

    screen.exportRows('csv');
    await until(() => expect(files).toHaveLength(1));
    expect(await files[0].text()).toBe(statementCsv(statement));
    screen.exportRows('json');
    await until(() => expect(files).toHaveLength(2));
    expect(JSON.parse(await files[1].text())).toEqual(statement);
    expect(client.list).not.toHaveBeenCalled();
    const anchors = click.mock.instances as unknown as HTMLAnchorElement[];
    expect(anchors.map((anchor) => anchor.download)).toEqual([
      `harness-statement-${month}.csv`,
      `harness-statement-${month}.json`,
    ]);
  });

  it('turns the heading export off for an empty statement', async () => {
    const month = monthOf(new Date());
    const statementMock = vi.fn(async (): Promise<HarnessCostStatement> => ({ month, lines: [], totals: [] }));
    const client = clientOf({ statement: statementMock });
    const button = { disabled: signal(false) } as unknown as DcfButtonComponent;
    UsageHeadingHandler.buttons.set([button]);
    const { fixture, root, until } = mount({ client });
    await until(() => expect(byTestId(root, 'usage-cost-row-p1-openai-gpt-4o')).not.toBeNull());
    tab(root, texts.view.statement)!.click();
    await until(() => expect(statementMock).toHaveBeenCalledWith(month));
    await until(() =>
      expect(byTestId(root, 'usage-summary-statement')?.querySelector('[data-slot="empty"]')).not.toBeNull()
    );
    fixture.detectChanges();
    expect(button.disabled()).toBe(true);
  });
});
