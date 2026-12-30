import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { HarnessContributionCatalogLike, HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flat, setup, texts } from '../../testing/setup';
import { monthLabel, monthOf } from '../../helpers/period';
import type {
  HarnessCostAgentLine,
  HarnessCostSessionLine,
  HarnessCostStatement,
} from '../../transport/cost-client';
import { DcfHarnessUsageSummaryComponent } from './summary.component';
import { harnessUsageSummaryTheme } from './theme';

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessUsageSummaryComponent> {
  const fixture = TestBed.createComponent(DcfHarnessUsageSummaryComponent);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  return fixture;
}

const root = (fixture: ComponentFixture<DcfHarnessUsageSummaryComponent>): HTMLElement => fixture.nativeElement;

function expectedNumber(value: number): string {
  return new Intl.NumberFormat().format(value);
}

function expectedCost(value: number, currency: string): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
  }).format(value);
}

function expectedTimestamp(value: string | number | Date): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

const ROWS: HarnessCostRow[] = [
  {
    id: 'row-1',
    provider: 'openai',
    model: 'gpt-4o',
    projectId: 'project-1',
    taskId: 'task-1',
    agentId: 'agent-1',
    runId: 'run-1',
    sessionId: 'session-1',
    inputTokens: 100,
    outputTokens: 200,
    totalCost: 1.5,
    currency: 'USD',
    createdAt: '2026-01-02T03:04:05.000Z',
  },
  {
    id: 'row-2',
    provider: 'anthropic',
    model: 'claude-3',
    inputTokens: 50,
    outputTokens: 60,
    totalCost: 2,
    currency: 'EUR',
    createdAt: '2026-01-03T04:05:06.000Z',
  },
  {
    id: 'row-3',
    provider: 'openai',
    model: 'gpt-4o-mini',
    inputTokens: 10,
    outputTokens: 20,
    totalCost: 0.5,
    currency: 'USD',
    createdAt: '2026-01-04T05:06:07.000Z',
  },
];

const WIDGET_CATALOG: HarnessContributionCatalogLike = {
  byKind: {
    usageWidget: [
      { id: 'spend-trend', label: 'Spend trend', order: 1 },
      { id: 'top-models', label: 'Top models', order: 2 },
    ],
  },
};

const SESSIONS: HarnessCostSessionLine[] = [
  {
    sessionId: 's-1',
    title: 'Order the report',
    deleted: false,
    workspaceId: 'ws-1',
    projectId: 'project-1',
    calls: 3,
    inputTokens: 1000,
    outputTokens: 200,
    spend: [{ amount: 1.5, currency: 'USD' }],
    priceUnknown: false,
    lastAt: Date.UTC(2026, 0, 2, 3, 4, 5),
  },
  {
    sessionId: 's-2',
    deleted: true,
    calls: 1,
    inputTokens: 10,
    outputTokens: 5,
    spend: [{ amount: 0.25, currency: 'USD' }],
    priceUnknown: false,
    lastAt: Date.UTC(2026, 0, 3, 4, 5, 6),
  },
  {
    sessionId: 's-3',
    title: 'No workspace',
    deleted: false,
    calls: 1,
    inputTokens: 10,
    outputTokens: 5,
    spend: [{ amount: 0.5, currency: 'USD' }],
    priceUnknown: false,
    lastAt: Date.UTC(2026, 0, 4, 5, 6, 7),
  },
];

const AGENTS: HarnessCostAgentLine[] = [
  {
    agentId: 'agent-1',
    name: 'Architect',
    calls: 9,
    inputTokens: 900,
    outputTokens: 90,
    spend: [{ amount: 18.25, currency: 'USD' }],
    priceUnknown: false,
    finishedTasks: 2,
    costPerFinished: { amount: 5, currency: 'USD' },
    retries: 2,
    retrySpend: [{ amount: 3, currency: 'USD' }],
  },
  {
    calls: 3,
    inputTokens: 300,
    outputTokens: 30,
    spend: [
      { amount: 2, currency: 'EUR' },
      { amount: 2, currency: 'USD' },
    ],
    priceUnknown: false,
    finishedTasks: 2,
    retries: 0,
    retrySpend: [],
  },
];

@Component({
  standalone: true,
  imports: [DcfHarnessUsageSummaryComponent],
  template: `
    <ngx-decaf-harness-usage-summary kind="sessions" [lines]="sessions" (sessionEvent)="open($event)" />
    @if (opened()) {
      <div data-testid="opened">
        <ngx-decaf-harness-usage-summary kind="calls" [rows]="calls" />
      </div>
    }
  `,
})
class SummaryHostComponent {
  readonly sessions = SESSIONS;
  readonly calls = [ROWS[0]];
  readonly opened = signal<string | null>(null);
  open(id: string | null): void {
    this.opened.set(id);
  }
}

describe('DcfHarnessUsageSummaryComponent', () => {
  beforeEach(() => setup());
  afterEach(() => vi.restoreAllMocks());

  it('C36 the summary shows the same data', () => {
    const fixture = mount({ rows: ROWS, catalog: WIDGET_CATALOG });
    const headers = Array.from(root(fixture).querySelectorAll('thead th')).map((node) => flat(node));

    expect(headers).toEqual([
      texts.createdAt,
      texts.provider,
      texts.model,
      texts.project,
      texts.task,
      texts.agent,
      texts.run,
      texts.session,
      texts.inputTokens,
      texts.outputTokens,
      texts.cost,
    ]);

    const firstRow = root(fixture).querySelectorAll('tbody tr')[0];
    const cells = Array.from(firstRow.querySelectorAll('td')).map((cell) => flat(cell));

    expect(cells).toEqual([
      expectedTimestamp(ROWS[0].createdAt),
      'openai',
      'gpt-4o',
      'project-1',
      'task-1',
      'agent-1',
      'run-1',
      'session-1',
      expectedNumber(100),
      expectedNumber(200),
      expectedCost(1.5, 'USD'),
    ]);


    expect(Array.from(root(fixture).querySelectorAll('[data-slot="widgets"] [data-slot="chip"]')).map(flat)).toEqual([
      'Spend trend',
      'Top models',
    ]);
    expect(flat(root(fixture).querySelector('[data-testid="usage-summary-calls"]'))).toContain('3');
  });

  it('renders an em dash for optional ids that are absent', () => {
    const fixture = mount({ rows: ROWS });
    const secondRow = root(fixture).querySelectorAll('tbody tr')[1];
    const cells = Array.from(secondRow.querySelectorAll('td')).map((cell) => flat(cell));

    expect(cells[3]).toBe('—');
    expect(cells[4]).toBe('—');
    expect(cells[5]).toBe('—');
    expect(cells[6]).toBe('—');
    expect(cells[7]).toBe('—');
  });


  it('includes explicit usageWidgets input alongside the catalog', () => {
    const fixture = mount({
      rows: ROWS,
      catalog: WIDGET_CATALOG,
      usageWidgets: [{ id: 'coverage', label: 'Coverage', order: 3 }],
    });

    expect(
      Array.from(root(fixture).querySelectorAll('[data-slot="widgets"] [data-slot="chip"]')).map((node) =>
        flat(node)
      )
    ).toEqual(['Spend trend', 'Top models', 'Coverage']);
  });

  it('renders the empty state with role=status when there are no rows', () => {
    const fixture = mount({ rows: [] });
    const empty = root(fixture).querySelector('[data-slot="empty"]');

    expect(empty).not.toBeNull();
    expect(empty?.getAttribute('role')).toBe('status');
    expect(flat(empty)).toBe(texts.empty);
    expect(root(fixture).querySelector('table')).toBeNull();
  });

  it('renders the card loading state instead of the empty state', () => {
    const fixture = mount({ rows: [], loading: true });

    expect(root(fixture).querySelector('[data-testid="settings-card-loading"]')).not.toBeNull();
    expect(root(fixture).querySelector('[data-slot="empty"]')).toBeNull();
  });

  it('renders the card error state', () => {
    const fixture = mount({ rows: [], error: 'network down' });
    const alert = root(fixture).querySelector('[data-testid="settings-card-error"]');

    expect(alert).not.toBeNull();
    expect(flat(alert)).toContain('network down');
    expect(root(fixture).querySelector('[data-slot="empty"]')).toBeNull();
  });

  it('shows an unknown price instead of zero for a call without a price', () => {
    const unpriced: HarnessCostRow = {
      provider: 'openai',
      model: 'gpt-5',
      inputTokens: 10,
      outputTokens: 20,
      totalCost: 0,
      currency: 'USD',
      priceKnown: false,
      createdAt: '2026-01-05T05:06:07.000Z',
    };
    const fixture = mount({ rows: [unpriced] });
    const cells = Array.from(root(fixture).querySelectorAll('tbody tr td')).map(flat);
    expect(cells.at(-1)).toBe(texts.priceUnknown);
  });

  it('shows the known part of an unknown-priced call next to the unknown label', () => {
    const partial: HarnessCostRow = {
      provider: 'openai',
      model: 'gpt-5',
      inputTokens: 600_000,
      outputTokens: 500_000,
      totalCost: 11.5,
      currency: 'USD',
      priceKnown: false,
      createdAt: '2026-01-05T05:06:07.000Z',
    };
    const fixture = mount({ rows: [partial] });
    const cells = Array.from(root(fixture).querySelectorAll('tbody tr td')).map(flat);
    expect(cells.at(-1)).toContain(expectedCost(11.5, 'USD'));
    expect(cells.at(-1)).toContain(texts.priceUnknown);
  });

  it('draws every call it is given, and the badge says the total, not the rows drawn', () => {
    const rows: HarnessCostRow[] = Array.from({ length: 50 }, (_, index) => ({ ...ROWS[0], id: `row-${index}` }));
    const fixture = mount({ rows, total: 120 });
    expect(root(fixture).querySelectorAll('tbody tr')).toHaveLength(50);
    expect(flat(root(fixture).querySelector('[data-testid="usage-summary-calls"]'))).toContain('120');
  });

  it('shows Show more while there are calls left, turns it off while a page is read, and asks for it', () => {
    const rows: HarnessCostRow[] = Array.from({ length: 50 }, (_, index) => ({ ...ROWS[0], id: `row-${index}` }));
    const fixture = mount({ rows, total: 120 });
    const asked: number[] = [];
    fixture.componentInstance.moreEvent.subscribe(() => asked.push(1));
    const button = (): HTMLButtonElement =>
      root(fixture).querySelector('[data-testid="usage-summary-more"] button') as HTMLButtonElement;

    expect(button()).not.toBeNull();
    button().click();
    expect(asked).toEqual([1]);

    fixture.componentRef.setInput('moreLoading', true);
    fixture.detectChanges();
    expect(button().disabled).toBe(true);

    fixture.componentRef.setInput('moreLoading', false);
    fixture.componentRef.setInput('rows', [...rows, ...Array.from({ length: 70 }, (_, index) => ({ ...ROWS[0], id: `next-${index}` }))]);
    fixture.detectChanges();
    expect(root(fixture).querySelector('[data-testid="usage-summary-more"]')).toBeNull();
  });

  it('a failed page keeps the rows, says why, and Show more asks again', () => {
    const rows: HarnessCostRow[] = Array.from({ length: 50 }, (_, index) => ({ ...ROWS[0], id: `row-${index}` }));
    const fixture = mount({ rows, total: 120, moreError: 'harness.ai.usage.moreError' });
    const asked: number[] = [];
    fixture.componentInstance.moreEvent.subscribe(() => asked.push(1));

    expect(root(fixture).querySelectorAll('tbody tr')).toHaveLength(50);
    expect(flat(root(fixture).querySelector('[data-testid="usage-summary-more-error"]'))).toBe(texts.moreError);
    const button = root(fixture).querySelector('[data-testid="usage-summary-more"] button') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    button.click();
    expect(asked).toEqual([1]);
  });

  it('lets the caller change a slot and keeps the others', () => {
    const fixture = mount({ rows: ROWS, theme: { table: 'w-auto' } });
    expect(root(fixture).querySelector('table')!.className).toBe('w-auto');
    expect(root(fixture).querySelector('th')!.className).toContain(harnessUsageSummaryTheme.headCell.split(' ')[0]);
    const sessions = mount({ kind: 'sessions', lines: SESSIONS, theme: { sessionName: 'w-auto' } });
    expect(root(sessions).querySelector('[data-testid="usage-session-row-s-1"] td > div')!.className).toBe('w-auto');
  });

  it('draws conversations and agents with their columns', () => {
    const conversations = mount({
      kind: 'sessions',
      lines: SESSIONS,
      names: { projects: { 'project-1': { name: 'Apollo' } } },
    });
    expect(
      Array.from(root(conversations).querySelectorAll('[data-testid="usage-summary-sessions"] thead th')).map(flat)
    ).toEqual([
      texts.sessions.name,
      texts.project,
      texts.calls,
      texts.inputTokens,
      texts.outputTokens,
      texts.cost,
      texts.sessions.last,
    ]);
    const first = root(conversations).querySelector('[data-testid="usage-session-row-s-1"]')!;
    expect(Array.from(first.querySelectorAll('td')).map(flat)).toEqual([
      'Order the report',
      'Apollo',
      expectedNumber(3),
      expectedNumber(1000),
      expectedNumber(200),
      expectedCost(1.5, 'USD'),
      expectedTimestamp(SESSIONS[0].lastAt),
    ]);
    expect(flat(root(conversations).querySelector('[data-testid="usage-summary-calls"]'))).toContain('3');
    expect(flat(root(conversations).querySelector('[data-testid="usage-summary-calls"]'))).toContain(
      texts.view.sessions
    );

    const agents = mount({
      kind: 'agents',
      lines: AGENTS,
      agentLimits: { 'agent-1': { spent: 6, cap: 10 } },
    });
    expect(
      Array.from(root(agents).querySelectorAll('[data-testid="usage-summary-agents"] thead th')).map(flat)
    ).toEqual([
      texts.agent,
      texts.calls,
      texts.inputTokens,
      texts.outputTokens,
      texts.cost,
      texts.agents.finished,
      texts.agents.perFinished,
      texts.agents.retries,
      texts.agents.retrySpend,
    ]);
    const architect = root(agents).querySelector('[data-testid="usage-agent-row-agent-1"]')!;
    expect(Array.from(architect.querySelectorAll('td')).map(flat)).toEqual([
      'Architect',
      expectedNumber(9),
      expectedNumber(900),
      expectedNumber(90),
      expectedCost(18.25, 'USD'),
      expectedNumber(2),
      expectedCost(5, 'USD'),
      expectedNumber(2),
      expectedCost(3, 'USD'),
    ]);
    expect(architect.querySelector('ngx-decaf-progress')).not.toBeNull();
    const nobody = root(agents).querySelector('[data-testid="usage-agent-row-none"]')!;
    expect(Array.from(nobody.querySelectorAll('td')).map(flat)).toEqual([
      texts.agents.noAgent,
      expectedNumber(3),
      expectedNumber(300),
      expectedNumber(30),
      `${expectedCost(2, 'EUR')}, ${expectedCost(2, 'USD')}`,
      expectedNumber(2),
      '—',
      expectedNumber(0),
      '—',
    ]);
    expect(nobody.querySelector('ngx-decaf-progress')).toBeNull();
  });

  it('opens one conversation into its calls', () => {
    const fixture = TestBed.createComponent(SummaryHostComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const toggle = (): HTMLButtonElement =>
      host.querySelector('[data-testid="usage-session-toggle-s-1"] button') as HTMLButtonElement;
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('[data-testid="opened"]')).toBeNull();

    toggle().click();
    fixture.detectChanges();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    const opened = host.querySelector('[data-testid="opened"]')!;
    expect(flat(opened.querySelector('thead'))).toContain(texts.createdAt);
    expect(opened.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(flat(opened)).toContain('gpt-4o');

    toggle().click();
    fixture.detectChanges();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('[data-testid="opened"]')).toBeNull();
  });

  it('a deleted one has no link', () => {
    const fixture = mount({ kind: 'sessions', lines: SESSIONS });
    expect(root(fixture).querySelector('[data-testid="usage-session-open-s-1"]')).not.toBeNull();
    expect(root(fixture).querySelector('[data-testid="usage-session-open-s-2"]')).toBeNull();
    expect(root(fixture).querySelector('[data-testid="usage-session-open-s-3"]')).toBeNull();
    const deleted = root(fixture).querySelector('[data-testid="usage-session-row-s-2"]')!;
    expect(flat(deleted)).toContain(texts.sessions.deleted);
    expect(flat(deleted)).toContain(texts.sessions.untitled);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    (root(fixture).querySelector('[data-testid="usage-session-open-s-1"] button') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenCalledWith(['/workspace', 'ws-1'], { queryParams: { sessionId: 's-1' } });
  });

  it('draws the statement with a total for each currency', () => {
    const month = monthOf(new Date());
    const statement: HarnessCostStatement = {
      month,
      lines: [
        {
          projectId: 'project-1',
          name: 'Apollo',
          billingCode: 'BILL-7',
          currency: 'USD',
          calls: 3,
          inputTokens: 1000,
          outputTokens: 200,
          cost: 4.25,
          callsWithoutPrice: 1,
        },
        { projectId: 'project-2', name: 'Hermes', currency: 'EUR', calls: 1, inputTokens: 10, outputTokens: 5, cost: 2, callsWithoutPrice: 0 },
        { currency: 'USD', calls: 2, inputTokens: 20, outputTokens: 10, cost: 1, callsWithoutPrice: 0 },
      ],
      totals: [
        { currency: 'EUR', calls: 1, cost: 2, callsWithoutPrice: 0 },
        { currency: 'USD', calls: 5, cost: 5.25, callsWithoutPrice: 1 },
      ],
    };
    const fixture = mount({ kind: 'statement', statement });
    expect(flat(root(fixture).querySelector('[data-testid="settings-card-title"]'))).toBe(
      `${texts.statement.title.replace('{month}', monthLabel(month, 'en'))} · ${texts.statement.untilToday}`
    );
    expect(flat(root(fixture).querySelector('[data-testid="usage-summary-calls"]'))).toBe('');
    expect(Array.from(root(fixture).querySelectorAll('thead th')).map(flat)).toEqual([
      texts.project,
      texts.statement.billing,
      texts.calls,
      texts.inputTokens,
      texts.outputTokens,
      texts.cost,
    ]);
    const rows = root(fixture).querySelectorAll('tbody tr');
    expect(rows).toHaveLength(3);
    expect(Array.from(rows[0].querySelectorAll('td')).map(flat)).toEqual([
      'Apollo',
      'BILL-7',
      expectedNumber(3),
      expectedNumber(1000),
      expectedNumber(200),
      expectedCost(4.25, 'USD'),
    ]);
    expect(Array.from(rows[1].querySelectorAll('td')).map(flat)).toEqual([
      'Hermes',
      '—',
      expectedNumber(1),
      expectedNumber(10),
      expectedNumber(5),
      expectedCost(2, 'EUR'),
    ]);
    expect(flat(rows[2])).toContain(texts.statement.noProject);
    const totals = root(fixture).querySelectorAll('tfoot tr');
    expect(totals).toHaveLength(2);
    expect(flat(totals[0])).toContain('EUR');
    expect(flat(totals[0])).toContain(expectedCost(2, 'EUR'));
    expect(flat(totals[0])).toContain(expectedNumber(1));
    expect(flat(totals[1])).toContain('USD');
    expect(flat(totals[1])).toContain(expectedCost(5.25, 'USD'));
    expect(flat(totals[1])).toContain(expectedNumber(5));
    expect(flat(root(fixture).querySelector('[data-testid="usage-statement-no-price"]'))).toContain(
      texts.budget.noPrice.replace('{count}', '1')
    );
  });

  it('draws the statement empty text when the month has no call', () => {
    const fixture = mount({
      kind: 'statement',
      statement: { month: monthOf(new Date()), lines: [], totals: [] },
    });
    const empty = root(fixture).querySelector('[data-slot="empty"]');
    expect(empty).not.toBeNull();
    expect(flat(empty)).toBe(texts.statement.none);
  });

  it('names the chosen month in the title while the statement loads', () => {
    const month = monthOf(new Date());
    const fixture = mount({ kind: 'statement', month, statement: null, loading: true });
    expect(flat(root(fixture).querySelector('[data-testid="settings-card-title"]'))).toBe(
      `${texts.statement.title.replace('{month}', monthLabel(month, 'en'))} · ${texts.statement.untilToday}`
    );
  });
});
