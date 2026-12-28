import type { HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import { describe, expect, it } from 'vitest';
import { spendCharts } from './charts';

const row = (over: Partial<HarnessCostRow>): HarnessCostRow => ({
  createdAt: new Date(2026, 0, 15, 12),
  provider: 'openai',
  model: 'gpt-4o',
  inputTokens: 0,
  outputTokens: 0,
  totalCost: 0,
  currency: 'USD',
  ...over,
});

describe('spendCharts', () => {
  it('keeps one chart for each currency, sorted by code, and adds the costs of a bucket', () => {
    const rows = [
      row({ createdAt: new Date(2026, 0, 15, 12), currency: 'usd', totalCost: 0.1 }),
      row({ createdAt: new Date(2026, 0, 15, 18), currency: 'usd', totalCost: 0.2 }),
      row({ createdAt: new Date(2026, 0, 16, 12), currency: 'usd', totalCost: 1 }),
      row({ createdAt: new Date(2026, 0, 15, 12), currency: 'eur', totalCost: 2 }),
    ];
    const charts = spendCharts(rows, 'day');
    expect(charts.map((chart) => chart.currency)).toEqual(['EUR', 'USD']);
    const day = (date: Date) =>
      date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    expect(charts[1].points).toEqual([
      { label: day(new Date(2026, 0, 15, 12)), cost: 0.3 },
      { label: day(new Date(2026, 0, 16, 12)), cost: 1 },
    ]);
  });

  it('reads a missing currency as USD and a missing cost as zero', () => {
    const charts = spendCharts(
      [
        row({ currency: '', totalCost: undefined }),
        row({ currency: 'usd', totalCost: 1 }),
      ],
      'day'
    );
    expect(charts).toHaveLength(1);
    expect(charts[0].currency).toBe('USD');
    expect(charts[0].points[0].cost).toBe(1);
  });

  it('leaves out a row without a real date', () => {
    const charts = spendCharts(
      [row({ createdAt: 'not a date', totalCost: 5 }), row({ totalCost: 1 })],
      'day'
    );
    expect(charts.flatMap((chart) => chart.points).map((point) => point.cost)).toEqual([1]);
  });

  it('groups by day, month and quarter with their labels', () => {
    const rows = [
      row({ createdAt: new Date(2026, 0, 31, 12), totalCost: 1 }),
      row({ createdAt: new Date(2026, 1, 1, 12), totalCost: 2 }),
      row({ createdAt: new Date(2026, 3, 1, 12), totalCost: 4 }),
    ];
    const short = (date: Date, options: Intl.DateTimeFormatOptions) =>
      date.toLocaleDateString(undefined, options);
    expect(spendCharts(rows, 'month')[0].points).toEqual([
      { label: short(new Date(2026, 0, 1), { month: 'short', year: 'numeric' }), cost: 1 },
      { label: short(new Date(2026, 1, 1), { month: 'short', year: 'numeric' }), cost: 2 },
      { label: short(new Date(2026, 3, 1), { month: 'short', year: 'numeric' }), cost: 4 },
    ]);
    expect(spendCharts(rows, 'quarter')[0].points).toEqual([
      { label: 'Q1 2026', cost: 3 },
      { label: 'Q2 2026', cost: 4 },
    ]);
  });

  it('splits a bucket by project, naming the one without a project with a dash', () => {
    const rows = [
      row({ projectId: 'b', totalCost: 1 }),
      row({ projectId: 'a', totalCost: 2 }),
      row({ projectId: 'b', totalCost: 3 }),
      row({ projectId: undefined, totalCost: 4 }),
    ];
    const points = spendCharts(rows, 'day', true)[0].points;
    expect(Object.fromEntries(points.map(({ project, cost }) => [project, cost]))).toEqual({
      b: 4,
      a: 2,
      '—': 4,
    });
    expect(points).toHaveLength(3);
  });

  it('rounds the cost to six decimals', () => {
    const charts = spendCharts([row({ totalCost: 0.1 }), row({ totalCost: 0.2 })], 'day');
    expect(charts[0].points[0].cost).toBe(0.3);
  });

  it('formats the day and month labels in the given language', () => {
    const date = new Date(2026, 0, 15, 12);
    const rows = [row({ createdAt: date, totalCost: 1 })];
    const label = (options: Intl.DateTimeFormatOptions) => date.toLocaleDateString('pt', options);
    expect(spendCharts(rows, 'day', false, 'pt')[0].points[0].label).toBe(label({ month: 'short', day: 'numeric' }));
    expect(spendCharts(rows, 'month', false, 'pt')[0].points[0].label).toBe(label({ month: 'short', year: 'numeric' }));
  });
});
