import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { By } from '@angular/platform-browser';
import { DcfApexBarChartComponent, DcfApexLineChartComponent } from '@decaf-ts/for-angular/charts';
import type { HarnessCostRow, OrchestrationUsage } from '@decaf-ts/harness-core/ui/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { costRow } from '@harness/testing/eval-fixtures';
import { usageCsv } from '../../helpers/export';
import { flat, setup, texts } from '../../testing/setup';
import { DcfHarnessUsageAttributionComponent, type HarnessProviderLimit } from './attribution.component';

type Fixture = ComponentFixture<DcfHarnessUsageAttributionComponent>;

function mount(inputs: Record<string, unknown> = {}): Fixture {
  const fixture = TestBed.createComponent(DcfHarnessUsageAttributionComponent);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  return fixture;
}

const root = (fixture: Fixture): HTMLElement => fixture.nativeElement;
const byTestId = (fixture: Fixture, id: string): HTMLElement | null => root(fixture).querySelector(`[data-testid="${id}"]`);
const count = (value: number): string => new Intl.NumberFormat().format(value);
const money = (value: number, currency: string): string =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(value);
const day = (date: string, locale = 'en'): string => new Date(date).toLocaleDateString(locale, { month: 'short', day: 'numeric' });
const lines = (fixture: Fixture) =>
  fixture.debugElement.queryAll(By.directive(DcfApexLineChartComponent)).map((node) => node.componentInstance as DcfApexLineChartComponent);
const bars = (fixture: Fixture) =>
  fixture.debugElement.queryAll(By.directive(DcfApexBarChartComponent)).map((node) => node.componentInstance as DcfApexBarChartComponent);

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const ROWS = [
  costRow({
    id: 'row-1',
    projectId: 'project-1',
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 100,
    outputTokens: 200,
    totalCost: 1.5,
  }),
  costRow({
    id: 'row-2',
    projectId: 'project-1',
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 50,
    outputTokens: 60,
    totalCost: 0.5,
  }),
  costRow({
    id: 'row-3',
    projectId: 'project-2',
    provider: 'anthropic',
    model: 'claude-3',
    inputTokens: 10,
    outputTokens: 20,
    totalCost: 2,
  }),
  costRow({
    id: 'row-4',
    projectId: 'project-1',
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 5,
    outputTokens: 5,
    totalCost: 1,
    currency: 'EUR',
  }),
];

const BUDGET = { currency: 'USD', limit: 10, spent: 9.5 };
const LIMITS: HarnessProviderLimit[] = [
  { id: 'openai', label: 'OpenAI', used: 9, limit: 10 },
  { id: 'anthropic', label: 'Anthropic', used: 10, limit: 10 },
];

const DAYS: HarnessCostRow[] = [
  costRow({
    id: 'stack-1',
    projectId: 'project-1',
    taskId: 'task-1',
    agentId: 'agent-1',
    provider: 'openai',
    model: 'gpt-4o',
    totalCost: 1,
    createdAt: '2026-01-02T03:04:05.000Z',
  }),
  costRow({
    id: 'stack-2',
    projectId: 'project-1',
    taskId: 'task-1',
    agentId: 'agent-1',
    provider: 'openai',
    model: 'gpt-4o',
    totalCost: 0.5,
    createdAt: '2026-01-03T03:04:05.000Z',
  }),
  costRow({
    id: 'stack-3',
    projectId: 'project-2',
    taskId: 'task-2',
    agentId: 'agent-2',
    provider: 'anthropic',
    model: 'claude-3',
    totalCost: 2,
    createdAt: '2026-01-03T04:04:05.000Z',
  }),
];

const TREE: HarnessCostRow[] = [
  costRow({
    id: 'drill-1',
    projectId: 'project-1',
    taskId: 'task-1',
    agentId: 'agent-1',
    provider: 'openai',
    model: 'gpt-4o',
    totalCost: 1.5,
  }),
  costRow({
    id: 'drill-2',
    projectId: 'project-1',
    taskId: 'task-1',
    agentId: 'agent-2',
    provider: 'openai',
    model: 'gpt-4o',
    totalCost: 0.5,
  }),
  costRow({
    id: 'drill-3',
    projectId: 'project-2',
    taskId: 'task-2',
    agentId: 'agent-3',
    provider: 'anthropic',
    model: 'claude-3',
    totalCost: 2,
  }),
];

describe('DcfHarnessUsageAttributionComponent', () => {
  beforeEach(() => setup());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('C39 the attribution shows the same data', () => {
    // Midday of the last day of the rows, so that today, the month and the projection have numbers.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-03T12:00:00.000Z') });
    const fixture = mount({ rows: DAYS });
    const tile = (id: string): string => flat(byTestId(fixture, `usage-cost-${id}`));
    expect(tile('calls')).toBe(`${count(3)} ${texts.calls}`);
    expect(tile('total-USD')).toContain(money(3.5, 'USD'));
    expect(tile('avg')).toContain(money(3.5 / 3, 'USD'));
    expect(tile('today')).toContain(money(2.5, 'USD'));
    expect(tile('mtd')).toContain(money(3.5, 'USD'));
    expect(tile('projected')).toContain(money((3.5 / 3) * 31, 'USD'));
    expect(tile('cache-savings')).toContain('%');

    expect(tile('project-project-1')).toBe(`project-1${money(1.5, 'USD')}`);
    expect(tile('project-project-2')).toBe(`project-2${money(2, 'USD')}`);
    expect(tile('model-gpt-4o')).toBe(`gpt-4o${money(1.5, 'USD')}`);
    expect(tile('model-claude-3')).toBe(`claude-3${money(2, 'USD')}`);
    expect(lines(fixture)[0].data()).toMatchObject([{ cost: 1 }, { cost: 2.5 }]);

    const first = byTestId(fixture, 'usage-cost-attribution')!.querySelector('tbody tr')!;
    expect(first.getAttribute('data-testid')).toBe('usage-cost-row-project-2-anthropic-claude-3');
    expect([...first.querySelectorAll('td')].map(flat)).toEqual([
      'project-2',
      'claude-3',
      'anthropic',
      count(1),
      count(DAYS[2].inputTokens),
      count(DAYS[2].outputTokens),
      money(2, 'USD'),
      money(2, 'USD'),
    ]);

    // The numbers and the rows live in settings cards, never in a card of their own.
    const outside = [...root(fixture).querySelectorAll('ngx-decaf-card')].filter(
      (card) => !card.closest('ngx-decaf-harness-settings-card')
    );
    expect(outside).toEqual([]);
  });

  it('C51 draws the two charts with Apex', () => {
    const fixture = mount({ rows: DAYS });
    const first = day('2026-01-02T03:04:05.000Z');
    const second = day('2026-01-03T03:04:05.000Z');
    expect(lines(fixture)).toHaveLength(1);
    expect(lines(fixture)[0].data()).toEqual([
      { label: first, cost: 1, series: texts.actualSpend },
      { label: second, cost: 2.5, series: texts.actualSpend },
    ]);
    expect(bars(fixture)).toHaveLength(1);
    expect(bars(fixture)[0].config()).toMatchObject({ xField: 'label', yField: 'cost', seriesField: 'project', stack: true });
    expect(bars(fixture)[0].data()).toEqual([
      { label: first, project: 'project-1', cost: 1 },
      { label: second, project: 'project-1', cost: 0.5 },
      { label: second, project: 'project-2', cost: 2 },
    ]);
  });

  it('gives each currency its own charts, and the budget a second line in the one of its currency', () => {
    const fixture = mount({ rows: ROWS, budget: { currency: 'USD', limit: 30, spent: 4 } });
    expect(lines(fixture).map((chart) => chart.data())).toMatchObject([
      [{ cost: 1, series: texts.actualSpend }],
      [{ cost: 4, series: texts.actualSpend }, { cost: 1, series: texts.dailyBudget }],
    ]);
    expect(bars(fixture)).toHaveLength(2);
  });

  it('groups the spend by month and quarter', () => {
    const fixture = mount({ rows: [...DAYS, costRow({ id: 'april', provider: 'openai', model: 'gpt-4o', totalCost: 4, createdAt: '2026-04-15T12:00:00.000Z' })] });
    const press = (scope: string) => {
      byTestId(fixture, `usage-cost-scope-${scope}`)!.querySelector('button')!.click();
      fixture.detectChanges();
      return lines(fixture)[0].data();
    };
    expect(press('month')).toMatchObject([{ cost: 3.5 }, { cost: 4 }]);
    expect(press('quarter')).toMatchObject([{ label: 'Q1 2026' }, { label: 'Q2 2026' }]);
    expect(byTestId(fixture, 'usage-cost-scope-quarter')!.querySelector('button')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('writes the chart labels in the language of the interface', async () => {
    const fixture = mount({ rows: DAYS });
    TestBed.inject(TranslateService).use('pt');
    const first = day('2026-01-02T03:04:05.000Z', 'pt');
    const second = day('2026-01-03T03:04:05.000Z', 'pt');
    const labels = (points: unknown): unknown[] => (points as { label: string }[]).map(({ label }) => label);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(labels(lines(fixture)[0].data())).toEqual([first, second]);
      expect(labels(bars(fixture)[0].data())).toEqual([first, second, second]);
    });
  });

  it('C49 draws no part without data', () => {
    const parts = ['usage-cost-budget', 'usage-cost-provider-limits', 'usage-guardrail-hard-stop', 'usage-cost-chrome'];
    const fixture = mount({ rows: DAYS });
    expect(parts.map((id) => byTestId(fixture, id))).toEqual([null, null, null, null]);
    // A budget alone brings no guardrail.
    fixture.componentRef.setInput('budget', BUDGET);
    fixture.detectChanges();
    expect(byTestId(fixture, 'usage-cost-budget')).not.toBeNull();
    expect(root(fixture).querySelector('[data-testid^="usage-guardrail-"]')).toBeNull();
    fixture.componentRef.setInput('guardrails', { hardStop: true, fallback: false });
    fixture.detectChanges();
    const states = [...root(fixture).querySelectorAll('[data-testid^="usage-guardrail-"]')].map((row) => [
      row.getAttribute('data-testid'),
      row.querySelector('[data-state]')!.getAttribute('data-state'),
    ]);
    expect(states).toEqual([
      ['usage-guardrail-hard-stop', 'on'],
      ['usage-guardrail-fallback', 'off'],
    ]);
  });

  it('counts the calls of the groups, not the groups', () => {
    const fixture = mount({ rows: [{ ...DAYS[0], calls: 4 }, DAYS[1]] });
    expect(flat(byTestId(fixture, 'usage-cost-calls'))).toContain(count(5));
  });

  it('renders spend, token, call and average-cost KPIs per currency', () => {
    const fixture = mount({ rows: ROWS });

    expect(byTestId(fixture, 'usage-cost-page')).not.toBeNull();
    expect(byTestId(fixture, 'usage-cost-tiles')).not.toBeNull();
    expect(byTestId(fixture, 'usage-cost-calls')?.textContent).toContain(count(4));

    expect(byTestId(fixture, 'usage-cost-total-USD')?.textContent).toContain(money(4, 'USD'));
    expect(byTestId(fixture, 'usage-cost-total-USD')?.textContent).toContain(count(3));
    expect(byTestId(fixture, 'usage-cost-total-EUR')?.textContent).toContain(money(1, 'EUR'));
    expect(byTestId(fixture, 'usage-cost-tokens')?.textContent).toContain(count(165));
    expect(byTestId(fixture, 'usage-cost-tokens')?.textContent).toContain(count(285));
    expect(byTestId(fixture, 'usage-cost-avg')?.textContent).toContain(money(1, 'EUR'));
  });

  it('folds rows into project → model attribution sorted by spend', () => {
    const fixture = mount({ rows: ROWS });

    expect(byTestId(fixture, 'usage-cost-empty')).toBeNull();

    const first = byTestId(fixture, 'usage-cost-row-project-1-openai-gpt-4o');
    const second = byTestId(fixture, 'usage-cost-row-project-2-anthropic-claude-3');
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();

    const cells = Array.from(first!.querySelectorAll('td')).map((cell) => flat(cell));
    expect(cells).toEqual([
      'project-1',
      'gpt-4o',
      'openai',
      count(3),
      count(155),
      count(265),
      money(3, 'USD'),
      money(1, 'USD'),
    ]);

    const rows = Array.from(byTestId(fixture, 'usage-cost-attribution')?.querySelectorAll('tbody tr') ?? []);
    expect(rows[0]).toBe(first);
    expect(rows[1]).toBe(second);
  });

  it('shows an unknown price instead of zero for a group with no known price', () => {
    const fixture = mount({
      rows: [costRow({ id: 'unpriced', provider: 'openai', model: 'gpt-5', totalCost: 0, priceKnown: false })],
    });
    const cells = Array.from(
      byTestId(fixture, 'usage-cost-row-project-1-openai-gpt-5')!.querySelectorAll('td')
    ).map(flat);
    expect(cells.at(-2)).toBe(texts.priceUnknown);
    expect(cells.at(-1)).toBe(texts.priceUnknown);
  });

  it('shows the known part of an unknown-priced group when it is above zero', () => {
    const fixture = mount({
      rows: [costRow({ id: 'partial-fast', provider: 'openai', model: 'gpt-5', totalCost: 11.5, priceKnown: false })],
    });
    const cells = Array.from(
      byTestId(fixture, 'usage-cost-row-project-1-openai-gpt-5')!.querySelectorAll('td')
    ).map(flat);
    expect(cells.at(-2)).toContain(money(11.5, 'USD'));
    expect(cells.at(-2)).toContain(texts.priceUnknown);
    expect(cells.at(-1)).toContain(money(11.5, 'USD'));
    expect(cells.at(-1)).toContain(texts.priceUnknown);
  });

  it('marks every aggregate that holds an unknown price and keeps a known zero plain', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-03T12:00:00.000Z') });
    const unknown = costRow({
      id: 'unpriced',
      provider: 'openai',
      model: 'gpt-5',
      totalCost: 0,
      priceKnown: false,
      createdAt: '2026-01-03T04:00:00.000Z',
    });
    const fixture = mount({ rows: [unknown] });
    const tile = (id: string): string => flat(byTestId(fixture, `usage-cost-${id}`));
    expect(tile('total-USD')).toContain(texts.priceUnknown);
    expect(tile('total-USD')).not.toContain(money(0, 'USD'));
    expect(tile('avg')).toContain(texts.priceUnknown);
    expect(tile('avg')).not.toContain(money(0, 'USD'));
    expect(tile('today')).toContain(texts.priceUnknown);
    expect(tile('mtd')).toContain(texts.priceUnknown);
    expect(tile('projected')).toContain(texts.priceUnknown);
    expect(tile('project-project-1')).toContain(texts.priceUnknown);
    expect(tile('model-gpt-5')).toContain(texts.priceUnknown);
    expect(tile('drill-project-project-1')).toContain(texts.priceUnknown);

    fixture.componentRef.setInput('rows', [
      costRow({ id: 'free', provider: 'mock', model: 'mock-model', totalCost: 0, createdAt: '2026-01-03T04:00:00.000Z' }),
    ]);
    fixture.detectChanges();
    expect(tile('total-USD')).toContain(money(0, 'USD'));
    expect(tile('total-USD')).not.toContain(texts.priceUnknown);
    expect(tile('avg')).toContain(money(0, 'USD'));
    expect(tile('avg')).not.toContain(texts.priceUnknown);
  });

  it('keeps a known zero total as a plain amount and marks a mixed total as incomplete', () => {
    const free = costRow({
      id: 'free',
      provider: 'mock',
      model: 'mock-model',
      totalCost: 0,
      priceKnown: true,
      createdAt: '2026-01-05T05:06:07.000Z',
    });
    const fixture = mount({ rows: [free] });
    const totalOf = (): string => flat(byTestId(fixture, 'usage-cost-total-USD'));
    expect(totalOf()).toContain(money(0, 'USD'));
    expect(totalOf()).not.toContain(texts.priceUnknown);

    fixture.componentRef.setInput('rows', [
      free,
      { ...free, id: 'known-cost', totalCost: 5 },
      { ...free, id: 'unknown', priceKnown: false },
    ]);
    fixture.detectChanges();
    expect(totalOf()).toContain(money(5, 'USD'));
    expect(totalOf()).toContain(texts.priceUnknown);
  });

  it('marks a mixed attribution group and keeps its known cost visible', () => {
    const fixture = mount({
      rows: [
        costRow({ id: 'known', provider: 'openai', model: 'gpt-5', totalCost: 1 }),
        costRow({ id: 'unknown', provider: 'openai', model: 'gpt-5', totalCost: 0, priceKnown: false }),
      ],
    });
    const cells = Array.from(
      byTestId(fixture, 'usage-cost-row-project-1-openai-gpt-5')!.querySelectorAll('td')
    ).map(flat);
    expect(cells.at(-2)).toContain(money(1, 'USD'));
    expect(cells.at(-2)).toContain(texts.priceUnknown);
    expect(cells.at(-1)).toContain(texts.priceUnknown);
    expect(flat(byTestId(fixture, 'usage-cost-project-project-1'))).toContain(texts.priceUnknown);
  });

  it('renders the budget meter and hard-stop threshold', () => {
    const fixture = mount({ rows: ROWS, budget: BUDGET });

    const budget = byTestId(fixture, 'usage-cost-budget');
    expect(budget).not.toBeNull();
    expect(budget?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('95');
    expect(budget?.textContent).toContain(money(9.5, 'USD'));
    expect(budget?.textContent).toContain(money(10, 'USD'));
    expect(budget?.textContent).not.toContain('hard stop');

    fixture.componentRef.setInput('budget', { ...BUDGET, spent: 10 });
    fixture.detectChanges();
    expect(byTestId(fixture, 'usage-cost-budget')?.textContent).toContain('hard stop');
  });

  it('renders the project → task → agent drill-down from attributed rows', () => {
    const fixture = mount({ rows: TREE });

    expect(byTestId(fixture, 'usage-cost-drilldown')).not.toBeNull();
    expect(byTestId(fixture, 'usage-cost-drill-project-project-1')).not.toBeNull();
    expect(byTestId(fixture, 'usage-cost-drill-project-project-2')).not.toBeNull();
    expect(byTestId(fixture, 'usage-cost-drill-task-project-1-task-1')).not.toBeNull();
    expect(byTestId(fixture, 'usage-cost-drill-agent-project-1-task-1-agent-1')).not.toBeNull();
    expect(byTestId(fixture, 'usage-cost-drill-agent-project-1-task-1-agent-2')).not.toBeNull();

    const project = byTestId(fixture, 'usage-cost-drill-project-project-1');
    expect(flat(project?.querySelector('summary'))).toContain('project-1');
    // Drill-down total reconciles with the flat attribution total (1.5 + 0.5).
    expect(flat(project)).toContain(money(2, 'USD'));
  });

  it('renders provider usage limits with clamped percentages', () => {
    const fixture = mount({ rows: ROWS, providerLimits: LIMITS });

    expect(byTestId(fixture, 'usage-cost-limit-openai')?.textContent).toContain('90%');
    expect(byTestId(fixture, 'usage-cost-limit-anthropic')?.textContent).toContain('100%');
  });

  it('renders the empty attribution state and no numbers', () => {
    const fixture = mount();

    expect(byTestId(fixture, 'usage-cost-empty')).not.toBeNull();
    expect(byTestId(fixture, 'usage-cost-empty')?.closest('ngx-decaf-harness-settings-card')).not.toBeNull();
    expect(byTestId(fixture, 'usage-cost-tiles')).toBeNull();
    expect(byTestId(fixture, 'usage-cost-calls')).toBeNull();
    expect(byTestId(fixture, 'usage-cost-avg')).toBeNull();
    expect(byTestId(fixture, 'usage-cost-budget')).toBeNull();
    expect(byTestId(fixture, 'usage-cost-provider-limits')).toBeNull();
  });

  it('renders the error input as an alert', () => {
    const fixture = mount({ error: 'cost ledger unavailable' });

    expect(root(fixture).querySelector('[role="alert"]')?.textContent).toContain('cost ledger unavailable');
  });

  it('neutralizes spreadsheet formula injection in CSV export cells', () => {
    const adversarial = ['=HYPERLINK("http://x","x")', '+1', '-1', '@cmd', '\tleading-tab', '\rleading-cr'];
    const rows = [
      costRow({
        id: 'normal',
        provider: 'openai',
        model: 'gpt-4o',
        totalCost: 1,
      }),
      ...adversarial.map((value, index) =>
        costRow({
          id: `adv-${index}`,
          provider: value,
          model: value,
          totalCost: 1,
        })
      ),
    ];
    const table = parseCsv(usageCsv(rows));
    const header = table[0];
    const idColumn = header.indexOf('id');
    const providerColumn = header.indexOf('provider');
    const modelColumn = header.indexOf('model');
    expect(providerColumn).toBeGreaterThanOrEqual(0);
    expect(modelColumn).toBeGreaterThanOrEqual(0);

    const byId = new Map(table.slice(1).map((cells) => [cells[idColumn], cells]));

    const normal = byId.get('normal');
    expect(normal).toBeDefined();
    expect(normal![providerColumn]).toBe('openai');
    expect(normal![modelColumn]).toBe('gpt-4o');

    adversarial.forEach((value, index) => {
      const cells = byId.get(`adv-${index}`);
      expect(cells).toBeDefined();
      expect(cells![providerColumn].startsWith("'")).toBe(true);
      expect(cells![modelColumn].startsWith("'")).toBe(true);
      expect(cells![providerColumn].slice(1)).toBe(value);
      expect(cells![modelColumn].slice(1)).toBe(value);
    });
  });

  it('does not say that there are no calls before it knows', () => {
    const fixture = mount({ loading: true });
    expect(byTestId(fixture, 'usage-cost-empty')).toBeNull();
  });

  it('the view of an orchestration has the parts of its map in order', () => {
    const usage: OrchestrationUsage = {
      rows: [
        costRow({ id: 'o1', taskId: 'task-1', agentId: 'agent-1', provider: 'openai', model: 'gpt-4o', inputTokens: 100, outputTokens: 100, cacheReadTokens: 300, totalCost: 0.5, calls: 2 }),
        costRow({ id: 'o2', taskId: 'task-2', agentId: 'agent-2', provider: 'anthropic', model: 'claude-3', inputTokens: 10, outputTokens: 10, totalCost: 0, priceKnown: false, calls: 1 }),
        costRow({ id: 'o3', provider: 'openai', model: 'gpt-4o', inputTokens: 0, outputTokens: 0, totalCost: 0.25 }),
      ],
      tasks: [
        { taskId: 'task-1', title: 'Build the page', status: 'done', reports: 2, rounds: 1 },
        { taskId: 'task-2', title: 'Review it', status: 'in_review', reports: 0, rounds: 0 },
      ],
      finished: 1,
      costPerFinished: { amount: 0.5, currency: 'USD' },
    };
    const fixture = mount({ rows: usage.rows, orchestration: usage, agentNames: { 'agent-1': 'Arquiteto' } });
    const parts = [
      ...root(fixture).querySelectorAll(
        '[data-testid="usage-cost-overview"], [data-testid="usage-orchestration-tasks"], [data-testid="usage-orchestration-agents"], [data-testid="usage-orchestration-models"]'
      ),
    ].map((element) => element.getAttribute('data-testid'));
    expect(parts).toEqual([
      'usage-cost-overview',
      'usage-orchestration-tasks',
      'usage-orchestration-agents',
      'usage-orchestration-models',
    ]);
    expect(flat(byTestId(fixture, 'usage-cost-per-finished'))).toContain(money(0.5, 'USD'));
    expect(byTestId(fixture, 'usage-cost-today')).toBeNull();
    expect(byTestId(fixture, 'usage-cost-projected')).toBeNull();
    expect(byTestId(fixture, 'usage-cost-attribution')).toBeNull();
    expect(byTestId(fixture, 'usage-cost-trends')).toBeNull();

    const rowText = (id: string, key: string): string =>
      flat(root(fixture).querySelector(`[data-testid="${id}"] [data-testid="usage-orchestration-${key}"]`));
    const taskOne = rowText('usage-orchestration-tasks', 'task-task-1');
    expect(taskOne).toContain('Build the page');
    expect(taskOne).toContain('Done');
    expect(taskOne).toContain(count(2));
    expect(taskOne).toContain(money(0.5, 'USD'));
    const tasksText = flat(byTestId(fixture, 'usage-orchestration-tasks'));
    expect(tasksText).toContain(texts.orchestration.tries);
    expect(tasksText).toContain(texts.orchestration.noTask);
    expect(tasksText).toContain(texts.priceUnknown);

    const agents = [...root(fixture).querySelectorAll('[data-testid="usage-orchestration-agents"] tbody tr')].map(flat);
    expect(agents.some((line) => line.includes('Arquiteto'))).toBe(true);
    expect(agents.some((line) => line.includes('agent-2'))).toBe(true);
    expect(agents.some((line) => line.includes(texts.orchestration.noAgent))).toBe(true);

    const models = flat(byTestId(fixture, 'usage-orchestration-models'));
    expect(models).toContain('75%');
    expect(models).toContain(money(1500, 'USD'));
    expect(models).toContain(texts.priceUnknown);
  });

  it('a model with an unknown price says so in the cost for a million', () => {
    const usage: OrchestrationUsage = {
      rows: [
        costRow({ id: 'm1', provider: 'openai', model: 'gpt-4o', inputTokens: 100, outputTokens: 0, totalCost: 2, calls: 1 }),
        costRow({ id: 'm2', provider: 'openai', model: 'gpt-4o', inputTokens: 100, outputTokens: 0, totalCost: 0, priceKnown: false, calls: 1 }),
      ],
      tasks: [],
      finished: 0,
    };
    const fixture = mount({ rows: usage.rows, orchestration: usage });
    const row = byTestId(fixture, 'usage-orchestration-model-openai-gpt-4o')!;
    const cells = [...row.querySelectorAll('td')].map(flat);
    expect(cells.at(-1)).toBe(texts.priceUnknown);
    expect(cells.at(-2)).toContain(texts.priceUnknown);
  });
});
