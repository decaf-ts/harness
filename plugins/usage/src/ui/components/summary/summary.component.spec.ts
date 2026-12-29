import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { HarnessContributionCatalogLike, HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flat, setup, texts } from '../../testing/setup';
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
  });
});
