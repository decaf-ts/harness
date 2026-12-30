import type { HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HarnessCostNames, HarnessCostStatement } from '../transport/cost-client';
import { downloadStatement, downloadUsage, statementCsv, statementJson, usageCsv, usageJson } from './export';

const row = (over: Partial<HarnessCostRow> = {}): HarnessCostRow => ({
  id: 'row-1',
  createdAt: new Date('2026-01-02T03:04:05.000Z'),
  provider: 'openai',
  model: 'gpt-4o',
  inputTokens: 10,
  outputTokens: 20,
  totalCost: 0.5,
  currency: 'usd',
  ...over,
});

const OLD_COLUMNS = [
  'id',
  'createdAt',
  'projectId',
  'taskId',
  'agentId',
  'runId',
  'sessionId',
  'stepId',
  'provider',
  'model',
  'inputTokens',
  'outputTokens',
  'cacheReadTokens',
  'cacheWriteTokens',
  'totalCost',
  'currency',
];

const HEADER = [...OLD_COLUMNS, 'projectName', 'billingCode', 'attempt'].join(',');

const NAMES: HarnessCostNames = {
  projects: { p1: { name: 'Apollo', billingCode: 'BILL-7' } },
  tasks: {},
  agents: {},
};

describe('usageCsv', () => {
  it('writes the fixed header and one line for each call', () => {
    expect(usageCsv([])).toBe(HEADER);
    const [head, line] = usageCsv([row()]).split('\r\n');
    expect(head).toBe(HEADER);
    expect(line.split(',')).toEqual([
      'row-1',
      '2026-01-02T03:04:05.000Z',
      '',
      '',
      '',
      '',
      '',
      '',
      'openai',
      'gpt-4o',
      '10',
      '20',
      '',
      '',
      '0.5',
      'usd',
      '',
      '',
      '1',
    ]);
    expect(usageCsv([row(), row({ id: 'row-2' })]).split('\r\n')).toHaveLength(3);
  });

  it('the new columns are the last ones', () => {
    const [head, line] = usageCsv([row({ projectId: 'p1', attempt: 2 })], NAMES).split('\r\n');
    expect(head.split(',')).toEqual([...OLD_COLUMNS, 'projectName', 'billingCode', 'attempt']);
    expect(line.split(',')).toHaveLength(OLD_COLUMNS.length + 3);
    expect(line.split(',').slice(-3)).toEqual(['Apollo', 'BILL-7', '2']);
    const unknown = usageCsv([row({ projectId: 'gone', attempt: 3 })], NAMES).split('\r\n')[1];
    expect(unknown.split(',').slice(-3)).toEqual(['', '', '3']);
  });

  it('neutralizes cells a spreadsheet would run as a formula', () => {
    for (const value of ['=1+1', '+SUM(A1)', '-2', '@cmd', '\t=1', '\r=1', '  =1']) {
      expect(usageCsv([row({ id: value })]), value).toContain(`'${value}`);
    }
    expect(usageCsv([row({ id: 'plain' })])).not.toContain("'plain");
  });

  it('quotes commas, quotes and new lines, and empties missing values', () => {
    const text = usageCsv([row({ id: 'a,b', projectId: 'say "hi"', taskId: 'line1\nline2' })]);
    expect(text.startsWith(`${HEADER}\r\n"a,b",2026-01-02T03:04:05.000Z,"say ""hi""","line1\nline2",`)).toBe(true);
    expect(usageCsv([row({ id: '=a,b' })])).toContain(`"'=a,b"`);
    expect(text).toContain(',openai,gpt-4o,');
  });
});

describe('usageJson', () => {
  it('writes the rows with their totals and the moment of the export', () => {
    const rows = [row(), row({ id: 'row-2', currency: 'eur', totalCost: 1.25, inputTokens: 5 })];
    const parsed = JSON.parse(usageJson(rows));
    expect(Number.isNaN(Date.parse(parsed.exportedAt))).toBe(false);
    expect(parsed.rows).toEqual(
      JSON.parse(JSON.stringify(rows.map((entry) => ({ ...entry, projectName: '', billingCode: '', attempt: 1 }))))
    );
    expect(parsed.totals).toEqual([
      { currency: 'EUR', totalCost: 1.25, inputTokens: 5, outputTokens: 20, calls: 1, hasUnknownPrice: false },
      { currency: 'USD', totalCost: 0.5, inputTokens: 10, outputTokens: 20, calls: 1, hasUnknownPrice: false },
    ]);
  });

  it('carries the project name, the billing code and the try of each call', () => {
    const parsed = JSON.parse(usageJson([row({ projectId: 'p1', attempt: 2 })], NAMES));
    expect(parsed.rows[0]).toMatchObject({ projectName: 'Apollo', billingCode: 'BILL-7', attempt: 2 });
  });
});

describe('downloadUsage', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ['csv', 'text/csv;charset=utf-8', '.csv', HEADER],
    ['json', 'application/json;charset=utf-8', '.json', '"rows"'],
  ] as const)('downloads a %s file and revokes its URL', (format, type, extension, body) => {
    vi.useFakeTimers();
    const blobs: Blob[] = [];
    const revoke = vi.fn();
    vi.stubGlobal('URL', {
      createObjectURL: (blob: Blob) => (blobs.push(blob), 'blob:usage'),
      revokeObjectURL: revoke,
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    downloadUsage([row()], format);

    expect(blobs).toHaveLength(1);
    expect(blobs[0].type).toBe(type);
    const anchor = click.mock.instances[0] as HTMLAnchorElement;
    expect(anchor.download).toMatch(new RegExp(`^harness-usage-.+\\${extension}$`));
    expect(document.body.contains(anchor)).toBe(false);
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:usage');
    return blobs[0].text().then((text) => expect(text).toContain(body));
  });
});

const STATEMENT: HarnessCostStatement = {
  month: '2026-06',
  lines: [
    {
      projectId: 'p1',
      name: '=cmd',
      billingCode: '+SUM(A1)',
      currency: 'USD',
      calls: 2,
      inputTokens: 10,
      outputTokens: 5,
      cost: 1.5,
      callsWithoutPrice: 1,
    },
    { currency: 'EUR', calls: 1, inputTokens: 3, outputTokens: 1, cost: 0.5, callsWithoutPrice: 0 },
  ],
  totals: [{ currency: 'USD', calls: 2, cost: 1.5, callsWithoutPrice: 1 }],
};

describe('the statement as a file', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('the statement as a file, with no cell that runs', () => {
    const lines = statementCsv(STATEMENT).split('\r\n');
    expect(lines[0]).toBe('month,project,billingCode,currency,calls,inputTokens,outputTokens,cost,callsWithoutPrice');
    expect(lines).toHaveLength(3);
    expect(lines[1].split(',')).toEqual(['2026-06', "'=cmd", "'+SUM(A1)", 'USD', '2', '10', '5', '1.5', '1']);
    expect(lines[2]).toBe('2026-06,,,EUR,1,3,1,0.5,0');
    expect(statementJson(STATEMENT)).toBe(JSON.stringify(STATEMENT, null, 2));
  });

  it('downloads the statement with the month in its name', () => {
    const blobs: Blob[] = [];
    vi.stubGlobal('URL', {
      createObjectURL: (blob: Blob) => (blobs.push(blob), 'blob:statement'),
      revokeObjectURL: () => undefined,
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    downloadStatement(STATEMENT, 'csv');
    downloadStatement(STATEMENT, 'json');

    expect(blobs).toHaveLength(2);
    expect(blobs[0].type).toBe('text/csv;charset=utf-8');
    expect(blobs[1].type).toBe('application/json;charset=utf-8');
    const anchors = click.mock.instances as unknown as HTMLAnchorElement[];
    expect(anchors.map((anchor) => anchor.download)).toEqual([
      'harness-statement-2026-06.csv',
      'harness-statement-2026-06.json',
    ]);
  });
});
