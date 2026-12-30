import { HarnessCostClientError, createHarnessCostClient, type HarnessCostClientOptions } from './cost-client';
import { type HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import { vi } from 'vitest';
import type { Mock } from 'vitest';

const ROWS: HarnessCostRow[] = [
  {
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
];

function jsonResponse(payload: unknown, init: { ok?: boolean; status?: number } = {}): Response {
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    json: async () => payload,
  } as unknown as Response;
}

function createClient(fetchImpl: Mock, overrides: Partial<HarnessCostClientOptions> = {}) {
  return createHarnessCostClient({
    baseUrl: 'http://api.test/',
    fetchImpl: fetchImpl as unknown as typeof fetch,
    ...overrides,
  });
}

describe('createHarnessCostClient', () => {
  it('issues a GET to ${baseUrl}/ai/cost and returns the cost row array', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(ROWS));
    const client = createClient(fetchImpl);

    const result = await client.list();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://api.test/ai/cost');
    expect(init).toMatchObject({
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    expect(result).toEqual(ROWS);
  });

  it('drops malformed rows and returns only the valid normalized rows', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        jsonResponse([
          null,
          42,
          'primitive',
          { model: 'gpt-4o', createdAt: '2026-01-02T03:04:05.000Z' },
          { provider: 'openai', createdAt: '2026-01-02T03:04:05.000Z' },
          ROWS[0],
        ])
      );
    const client = createClient(fetchImpl);

    await expect(client.list()).resolves.toEqual(ROWS);
  });

  it('coerces a non-string currency and non-finite numbers instead of throwing', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse([
        {
          provider: 'openai',
          model: 'gpt-4o',
          currency: 123,
          inputTokens: Infinity,
          outputTokens: NaN,
          totalCost: -Infinity,
          createdAt: '2026-01-02T03:04:05.000Z',
        },
      ])
    );
    const client = createClient(fetchImpl);

    const result = await client.list();

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      provider: 'openai',
      model: 'gpt-4o',
      currency: 'USD',
      inputTokens: 0,
      outputTokens: 0,
      totalCost: 0,
    });
  });

  it('throws HarnessCostClientError when response.json() rejects with malformed JSON', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token');
      },
    } as unknown as Response);
    const client = createClient(fetchImpl);

    await expect(client.list()).rejects.toBeInstanceOf(HarnessCostClientError);
  });

  it('serializes query filters and skips empty or undefined values', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse([]));
    const client = createClient(fetchImpl);

    await client.list({
      provider: 'openai',
      model: 'gpt-4o',
      projectId: '',
      sessionId: undefined,
      from: 0,
      to: '2026-01-31T00:00:00.000Z',
    });

    const [url] = fetchImpl.mock.calls[0];
    const parsed = new URL(url as string);

    expect(`${parsed.origin}${parsed.pathname}`).toBe('http://api.test/ai/cost');
    expect(parsed.searchParams.get('provider')).toBe('openai');
    expect(parsed.searchParams.get('model')).toBe('gpt-4o');
    expect(parsed.searchParams.get('from')).toBe('0');
    expect(parsed.searchParams.get('to')).toBe('2026-01-31T00:00:00.000Z');
    expect(parsed.searchParams.has('projectId')).toBe(false);
    expect(parsed.searchParams.has('sessionId')).toBe(false);
  });

  it('merges configured headers and honors a custom path', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse([]));
    const client = createClient(fetchImpl, {
      path: '/v1/cost',
      headers: { 'X-Tenant': 'acme' },
    });

    await client.list();

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://api.test/v1/cost');
    expect((init as RequestInit).headers).toMatchObject({
      Accept: 'application/json',
      'X-Tenant': 'acme',
    });
  });

  it('throws HarnessCostClientError on a non-2xx response', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: 'boom' }, { ok: false, status: 503 }));
    const client = createClient(fetchImpl);

    await expect(client.list()).rejects.toBeInstanceOf(HarnessCostClientError);
    await expect(client.list()).rejects.toThrow(/503/);
  });

  it('throws HarnessCostClientError when the payload is not an array', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ rows: ROWS }));
    const client = createClient(fetchImpl);

    await expect(client.list()).rejects.toBeInstanceOf(HarnessCostClientError);
  });

  it('throws HarnessCostClientError when no fetch implementation is available', async () => {
    const originalFetch = (globalThis as unknown as { fetch?: typeof fetch }).fetch;
    (globalThis as unknown as { fetch?: typeof fetch }).fetch = undefined;
    try {
      const client = createHarnessCostClient({ baseUrl: 'http://api.test' });
      await expect(client.list()).rejects.toBeInstanceOf(HarnessCostClientError);
    } finally {
      (globalThis as unknown as { fetch?: typeof fetch }).fetch = originalFetch;
    }
  });

  it('reads the groups added up by the server, keeping their calls count', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ groups: [{ ...ROWS[0], calls: 4 }, null] }));
    const client = createClient(fetchImpl);

    const groups = await client.groups({ from: '2026-01-01', to: '2026-01-31' });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://api.test/ai/cost/groups?from=2026-01-01&to=2026-01-31');
    expect(init).toMatchObject({ method: 'GET', cache: 'no-store' });
    expect(groups).toEqual([{ ...ROWS[0], calls: 4 }]);
  });

  it('refuses a groups answer without a groups array', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(ROWS));
    const client = createClient(fetchImpl);

    await expect(client.groups({ from: '2026-01-01', to: '2026-01-31' })).rejects.toBeInstanceOf(HarnessCostClientError);
  });

  it('reads one page of calls and its total', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ rows: ROWS, total: 81 }));
    const client = createClient(fetchImpl);

    const answer = await client.page({ from: '2026-01-01', to: '2026-01-31' }, 2, 50);

    const [url] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://api.test/ai/cost/page?from=2026-01-01&to=2026-01-31&page=2&limit=50');
    expect(answer).toEqual({ rows: ROWS, total: 81 });
  });

  it('refuses a page answer without rows or a finite total', async () => {
    for (const payload of [{ rows: ROWS }, { total: 2 }, { rows: 'x', total: 2 }, { rows: ROWS, total: 'many' }, null]) {
      const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(payload));
      const client = createClient(fetchImpl);
      await expect(client.page({ from: '2026-01-01', to: '2026-01-31' }, 1, 50)).rejects.toBeInstanceOf(
        HarnessCostClientError
      );
    }
  });
});

describe('createHarnessCostClient names', () => {
  it('reads the names of projects, tasks and agents for a range', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        projects: { p1: { name: 'Apollo', billingCode: 'B-1' }, p2: { name: 7 } },
        tasks: { t1: 'Build page', t2: 9 },
        agents: { a1: 'Architect' },
      })
    );
    const client = createClient(fetchImpl);

    const names = await client.names({ from: '2026-01-01', to: '2026-01-31' });

    const [url] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://api.test/ai/cost/names?from=2026-01-01&to=2026-01-31');
    expect(names).toEqual({
      projects: { p1: { name: 'Apollo', billingCode: 'B-1' } },
      tasks: { t1: 'Build page' },
      agents: { a1: 'Architect' },
    });
  });

  it('refuses a names answer without the three maps', async () => {
    for (const payload of [{ projects: {}, tasks: {} }, { projects: [], tasks: {}, agents: {} }, null]) {
      const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(payload));
      const client = createClient(fetchImpl);
      await expect(client.names({ from: '2026-01-01', to: '2026-01-31' })).rejects.toBeInstanceOf(
        HarnessCostClientError
      );
    }
  });
});
