import type { HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadUsage, usageCsv, usageJson } from './export';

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

const HEADER =
  'id,createdAt,projectId,taskId,agentId,runId,sessionId,stepId,provider,model,inputTokens,outputTokens,cacheReadTokens,cacheWriteTokens,totalCost,currency';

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
    ]);
    expect(usageCsv([row(), row({ id: 'row-2' })]).split('\r\n')).toHaveLength(3);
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
    expect(parsed.rows).toEqual(JSON.parse(JSON.stringify(rows)));
    expect(parsed.totals).toEqual([
      { currency: 'EUR', totalCost: 1.25, inputTokens: 5, outputTokens: 20, calls: 1, hasUnknownPrice: false },
      { currency: 'USD', totalCost: 0.5, inputTokens: 10, outputTokens: 20, calls: 1, hasUnknownPrice: false },
    ]);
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
