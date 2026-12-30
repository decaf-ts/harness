import { normalizeCostRow, summarizeCostRows, type HarnessCostRow } from './cost-types';

function row(overrides: Partial<HarnessCostRow> & Pick<HarnessCostRow, 'provider' | 'model'>): HarnessCostRow {
  return {
    inputTokens: 0,
    outputTokens: 0,
    totalCost: 0,
    currency: 'USD',
    createdAt: '2026-01-02T03:04:05.000Z',
    ...overrides,
  };
}

describe('normalizeCostRow', () => {
  it('drops null, primitive, and provider/model-less rows', () => {
    expect(normalizeCostRow(null)).toBeUndefined();
    expect(normalizeCostRow(undefined)).toBeUndefined();
    expect(normalizeCostRow(42)).toBeUndefined();
    expect(normalizeCostRow('row')).toBeUndefined();
    expect(
      normalizeCostRow({
        model: 'gpt-4o',
        createdAt: '2026-01-02T03:04:05.000Z',
      })
    ).toBeUndefined();
    expect(
      normalizeCostRow({
        provider: 'openai',
        createdAt: '2026-01-02T03:04:05.000Z',
      })
    ).toBeUndefined();
  });

  it('keeps the unknown-price flag and the served service tier when present', () => {
    const normalized = normalizeCostRow({
      provider: 'openai',
      model: 'gpt-5',
      totalCost: 0,
      currency: 'USD',
      priceKnown: false,
      serviceTier: 'priority',
      createdAt: '2026-01-02T03:04:05.000Z',
    });
    expect(normalized).toMatchObject({ priceKnown: false, serviceTier: 'priority' });
    expect(
      normalizeCostRow({
        provider: 'openai',
        model: 'gpt-5',
        createdAt: '2026-01-02T03:04:05.000Z',
      })
    ).not.toHaveProperty('priceKnown');
  });

  it('keeps a finite calls count of a group and omits it otherwise', () => {
    const base = { provider: 'openai', model: 'gpt-4o', createdAt: '2026-01-02T03:04:05.000Z' };
    expect(normalizeCostRow({ ...base, calls: 7 })).toMatchObject({ calls: 7 });
    expect(normalizeCostRow(base)).not.toHaveProperty('calls');
    expect(normalizeCostRow({ ...base, calls: 'seven' })).not.toHaveProperty('calls');
    expect(normalizeCostRow({ ...base, calls: Number.POSITIVE_INFINITY })).not.toHaveProperty('calls');
  });

  it('keeps a finite attempt and omits it otherwise', () => {
    const base = { provider: 'openai', model: 'gpt-4o', createdAt: '2026-01-02T03:04:05.000Z' };
    expect(normalizeCostRow({ ...base, attempt: 2 })).toMatchObject({ attempt: 2 });
    expect(normalizeCostRow(base)).not.toHaveProperty('attempt');
    expect(normalizeCostRow({ ...base, attempt: 'two' })).not.toHaveProperty('attempt');
  });

  it('coerces a non-string currency and non-finite numbers', () => {
    const normalized = normalizeCostRow({
      provider: 'openai',
      model: 'gpt-4o',
      currency: 123,
      inputTokens: Infinity,
      outputTokens: NaN,
      totalCost: -Infinity,
      createdAt: '2026-01-02T03:04:05.000Z',
    });

    expect(normalized).toMatchObject({
      provider: 'openai',
      model: 'gpt-4o',
      currency: 'USD',
      inputTokens: 0,
      outputTokens: 0,
      totalCost: 0,
    });
  });

  it('drops rows whose createdAt is an invalid Date, a non-finite number, a blank string, or an unsupported type', () => {
    const invalidTimestamps: unknown[] = [
      new Date('nope'),
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      '',
      '   ',
      {},
      [],
      true,
      null,
    ];

    for (const createdAt of invalidTimestamps) {
      expect(() =>
        normalizeCostRow({
          provider: 'openai',
          model: 'gpt-4o',
          createdAt,
        })
      ).not.toThrow();
      expect(
        normalizeCostRow({
          provider: 'openai',
          model: 'gpt-4o',
          createdAt,
        })
      ).toBeUndefined();
    }
  });

  it('drops rows whose provider or model is whitespace-only', () => {
    for (const provider of ['', '   ', '\t\n']) {
      expect(
        normalizeCostRow({
          provider,
          model: 'gpt-4o',
          createdAt: '2026-01-02T03:04:05.000Z',
        })
      ).toBeUndefined();
    }

    for (const model of ['', '   ', '\t\n']) {
      expect(
        normalizeCostRow({
          provider: 'openai',
          model,
          createdAt: '2026-01-02T03:04:05.000Z',
        })
      ).toBeUndefined();
    }
  });
});

describe('summarizeCostRows', () => {
  it('skips null and non-object entries', () => {
    const malformed = [null, 5, 'row', undefined] as unknown as readonly HarnessCostRow[];

    expect(summarizeCostRows(malformed)).toEqual([]);
  });

  it('falls back to USD when currency is not a string', () => {
    const rows = [
      row({
        provider: 'openai',
        model: 'gpt-4o',
        totalCost: 3,
        currency: 99 as unknown as string,
      }),
    ];

    expect(summarizeCostRows(rows)).toEqual([
      { currency: 'USD', totalCost: 3, inputTokens: 0, outputTokens: 0, calls: 1, hasUnknownPrice: false },
    ]);
  });

  it('counts non-finite totalCost/inputTokens/outputTokens as zero', () => {
    const rows = [
      row({
        provider: 'openai',
        model: 'gpt-4o',
        totalCost: Infinity,
        inputTokens: NaN,
        outputTokens: -Infinity,
      }),
    ];

    expect(summarizeCostRows(rows)).toEqual([
      { currency: 'USD', totalCost: 0, inputTokens: 0, outputTokens: 0, calls: 1, hasUnknownPrice: false },
    ]);
  });

  it('aggregates valid rows per currency and sorts by currency', () => {
    const rows = [
      row({
        provider: 'openai',
        model: 'gpt-4o',
        currency: 'usd',
        totalCost: 1.5,
        inputTokens: 100,
        outputTokens: 200,
      }),
      row({
        provider: 'anthropic',
        model: 'claude-3',
        currency: 'EUR',
        totalCost: 2,
        inputTokens: 10,
        outputTokens: 20,
      }),
      row({
        provider: 'openai',
        model: 'gpt-4o-mini',
        currency: 'USD',
        totalCost: 0.5,
        inputTokens: 30,
        outputTokens: 40,
      }),
    ];

    expect(summarizeCostRows(rows)).toEqual([
      { currency: 'EUR', totalCost: 2, inputTokens: 10, outputTokens: 20, calls: 1, hasUnknownPrice: false },
      {
        currency: 'USD',
        totalCost: 2,
        inputTokens: 130,
        outputTokens: 240,
        calls: 2,
        hasUnknownPrice: false,
      },
    ]);
  });

  it('adds the calls count of a row, absent being one call', () => {
    const rows = [
      row({ provider: 'openai', model: 'gpt-4o', calls: 5 }),
      row({ provider: 'openai', model: 'gpt-4o' }),
      row({ provider: 'openai', model: 'gpt-4o', calls: Number.NaN }),
    ];
    expect(summarizeCostRows(rows)).toEqual([
      { currency: 'USD', totalCost: 0, inputTokens: 0, outputTokens: 0, calls: 7, hasUnknownPrice: false },
    ]);
  });

  it('marks a currency total when any row has an unknown price, but not for a known zero', () => {
    const rows = [
      row({ provider: 'mock', model: 'mock-model', totalCost: 0 }),
      row({ provider: 'openai', model: 'gpt-5', totalCost: 0, priceKnown: false }),
      row({ provider: 'openai', model: 'gpt-5', totalCost: 0, currency: 'EUR', priceKnown: false }),
    ];

    expect(summarizeCostRows(rows)).toEqual([
      {
        currency: 'EUR',
        totalCost: 0,
        inputTokens: 0,
        outputTokens: 0,
        calls: 1,
        hasUnknownPrice: true,
      },
      {
        currency: 'USD',
        totalCost: 0,
        inputTokens: 0,
        outputTokens: 0,
        calls: 2,
        hasUnknownPrice: true,
      },
    ]);
    expect(summarizeCostRows([row({ provider: 'mock', model: 'mock-model', totalCost: 0 })])).toEqual([
      { currency: 'USD', totalCost: 0, inputTokens: 0, outputTokens: 0, calls: 1, hasUnknownPrice: false },
    ]);
  });

  it('hardens against malformed runtime data cast to readonly HarnessCostRow[]', () => {
    const rows = [
      null,
      {
        provider: 'openai',
        model: 'gpt-4o',
        currency: 42,
        totalCost: 'cheap',
        inputTokens: NaN,
        outputTokens: Infinity,
      },
      {
        provider: 'anthropic',
        model: 'claude-3',
        currency: 'eur',
        totalCost: 4,
        inputTokens: 1,
        outputTokens: 2,
      },
    ] as unknown as readonly HarnessCostRow[];

    expect(summarizeCostRows(rows)).toEqual([
      { currency: 'EUR', totalCost: 4, inputTokens: 1, outputTokens: 2, calls: 1, hasUnknownPrice: false },
      { currency: 'USD', totalCost: 0, inputTokens: 0, outputTokens: 0, calls: 1, hasUnknownPrice: false },
    ]);
  });
});
