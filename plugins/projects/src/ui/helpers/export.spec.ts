/**
 * @module harness-projects/ui/helpers/export.spec
 * @description Table of the projects CSV export, its formula protection and its quoting.
 */
import { describe, expect, it } from 'vitest';
import type { ProjectLine } from '@decaf-ts/harness/shared';
import { projectsCsv } from './export';

function line(overrides: Partial<ProjectLine> & { id: string; name: string; key: string }): ProjectLine {
  return {
    pinned: false,
    folders: 1,
    openTasks: 0,
    running: 0,
    blocked: 0,
    waiting: 0,
    failedChecks: 0,
    agents: [],
    spend: [],
    priceUnknown: false,
    health: 'healthy',
    reasons: [],
    ...overrides,
  };
}

describe('projectsCsv', () => {
  it('one line for each currency', () => {
    const text = projectsCsv([
      line({
        id: 'p1',
        name: 'Alpha',
        key: 'ALP',
        billingCode: 'B-1',
        pausedAt: 1_699_000_000_000,
        folders: 2,
        openTasks: 3,
        running: 1,
        blocked: 2,
        spend: [
          { amount: 6, currency: 'USD' },
          { amount: 10, currency: 'EUR' },
        ],
        budget: { limit: 100, spent: 16, left: 84, currency: 'USD', state: 'ok', alertAt: 80 },
      }),
      line({ id: 'p2', name: 'Beta', key: 'BET', archivedAt: 1_699_000_000_000 }),
    ]);
    const rows = text.split('\r\n');
    expect(rows[0]).toBe(
      'name,key,billingCode,state,folders,openTasks,running,blocked,spend,currency,priceUnknown,budget'
    );
    expect(rows).toHaveLength(4);
    expect(rows[1]).toBe('Alpha,ALP,B-1,paused,2,3,1,2,6,USD,false,100');
    expect(rows[2]).toBe('Alpha,ALP,B-1,paused,2,3,1,2,10,EUR,false,100');
    expect(rows[3]).toBe('Beta,BET,,archived,1,0,0,0,0,,false,');
  });

  it('a name that begins with =, +, - or @ is not run', () => {
    const text = projectsCsv([
      line({ id: 'p1', name: '=SUM(A1)', key: 'K1' }),
      line({ id: 'p2', name: '+1', key: 'K2' }),
      line({ id: 'p3', name: '-2', key: 'K3' }),
      line({ id: 'p4', name: '@cmd', key: 'K4' }),
    ]);
    const cells = text
      .split('\r\n')
      .slice(1)
      .map((row) => row.split(',')[0]);
    expect(cells).toEqual(["'=SUM(A1)", "'+1", "'-2", "'@cmd"]);
  });

  it('quotes, commas and line breaks', () => {
    const text = projectsCsv([
      line({ id: 'p1', name: 'A "b", c\nd', key: 'K,1' }),
    ]);
    const rows = text.split('\r\n');
    expect(rows[1]).toBe('"A ""b"", c\nd","K,1",,active,1,0,0,0,0,,false,');
  });
});
