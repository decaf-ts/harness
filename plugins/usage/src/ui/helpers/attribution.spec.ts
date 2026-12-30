import type { HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import { describe, expect, it } from 'vitest';
import { attributionOf, byKey, modelFacts } from './attribution';

const row = (overrides: Partial<HarnessCostRow>): HarnessCostRow => ({
  provider: 'openai',
  model: 'gpt-4o',
  projectId: 'project-1',
  inputTokens: 100,
  outputTokens: 20,
  totalCost: 1,
  currency: 'USD',
  createdAt: '2026-01-02T03:04:05.000Z',
  ...overrides,
});

const ROWS: HarnessCostRow[] = [
  row({ id: 'r1', taskId: 'task-1', agentId: 'agent-1', inputTokens: 100, outputTokens: 20, totalCost: 1 }),
  row({ id: 'r2', taskId: 'task-1', agentId: 'agent-2', inputTokens: 50, outputTokens: 10, totalCost: 0.5, model: 'gpt-4o-mini' }),
  row({ id: 'r3', taskId: 'task-2', agentId: 'agent-1', provider: 'anthropic', model: 'claude-3', inputTokens: 10, outputTokens: 5, totalCost: 2 }),
];

describe('byKey', () => {
  it('the tables have the same totals', () => {
    const total = attributionOf(ROWS).reduce(
      (acc, entry) => ({
        calls: acc.calls + entry.calls,
        inputTokens: acc.inputTokens + entry.inputTokens,
        outputTokens: acc.outputTokens + entry.outputTokens,
        cost: acc.cost + entry.cost,
      }),
      { calls: 0, inputTokens: 0, outputTokens: 0, cost: 0 }
    );
    for (const field of ['taskId', 'agentId', 'model'] as const) {
      const groups = byKey(ROWS, field);
      const sum = groups.reduce(
        (acc, entry) => ({
          calls: acc.calls + entry.calls,
          inputTokens: acc.inputTokens + entry.inputTokens,
          outputTokens: acc.outputTokens + entry.outputTokens,
          cost: acc.cost + entry.cost,
        }),
        { calls: 0, inputTokens: 0, outputTokens: 0, cost: 0 }
      );
      expect(sum, field).toEqual(total);
    }
    expect(byKey(ROWS, 'taskId').map((entry) => entry.key).sort()).toEqual(['task-1', 'task-2']);
    expect(byKey(ROWS, 'agentId').map((entry) => entry.key).sort()).toEqual(['agent-1', 'agent-2']);
    expect(byKey(ROWS, 'model').map((entry) => `${entry.provider}/${entry.model}`).sort()).toEqual([
      'anthropic/claude-3',
      'openai/gpt-4o',
      'openai/gpt-4o-mini',
    ]);
  });
});

describe('modelFacts', () => {
  it('the share of the cache and the cost for a million of each model', () => {
    const known = modelFacts([
      row({ inputTokens: 100, outputTokens: 100, cacheReadTokens: 300, cacheWriteTokens: 0, totalCost: 0.5 }),
      row({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalCost: 0.5 }),
    ]);
    expect(known.cacheHit).toBe(75);
    expect(known.perMillion).toBeCloseTo((1 / 500) * 1e6);
    expect(modelFacts([row({ priceKnown: false, totalCost: 0 })]).perMillion).toBeUndefined();
    expect(modelFacts([row({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 })]).cacheHit).toBeUndefined();
  });
});
