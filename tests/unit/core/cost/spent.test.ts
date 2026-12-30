import "reflect-metadata";
import type { CostRow } from "../../../../src/backend/core/cost/CostRow";
import { spentIn } from "../../../../src/backend/core/cost/spent";
import { describe, expect, it } from "vitest";

const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;

function row(overrides: Partial<CostRow> = {}): CostRow {
  return {
    id: overrides.id ?? "row",
    provider: "mock",
    model: "mock-model",
    inputTokens: 0,
    outputTokens: 0,
    inputCost: 0,
    outputCost: 0,
    cacheReadCost: 0,
    cacheWriteCost: 0,
    reasoningCost: 0,
    totalCost: 0,
    currency: "USD",
    priceKnown: true,
    createdAt: NOW,
    ...overrides,
  } as CostRow;
}

describe("spentIn", () => {
  it("adds by project, provider, agent, run and day", () => {
    const rows = [
      row({ id: "a", projectId: "p1", provider: "mock", agentId: "a1", totalCost: 2 }),
      row({ id: "b", projectId: "p2", provider: "mock", agentId: "a1", totalCost: 3 }),
      row({ id: "c", projectId: "p1", provider: "other", agentId: "a2", totalCost: 4 }),
      row({ id: "d", projectId: "p1", provider: "mock", agentId: "a1", runId: "r1", totalCost: 5 }),
      row({ id: "e", projectId: "p1", provider: "mock", agentId: "a1", totalCost: 7, createdAt: NOW - DAY }),
      row({ id: "f", projectId: "p1", provider: "other", agentId: "a1", totalCost: 6 }),
      row({ id: "g", projectId: "p1", provider: "mock", agentId: "a2", totalCost: 8 }),
    ];
    const filter = { projectId: "p1", provider: "mock", agentId: "a1" };
    expect(spentIn(rows, filter, "month", NOW)).toEqual({
      amounts: { USD: 14 },
      calls: 3,
      callsWithoutPrice: 0,
    });
    expect(spentIn(rows, filter, "day", NOW)).toEqual({
      amounts: { USD: 7 },
      calls: 2,
      callsWithoutPrice: 0,
    });
    expect(spentIn(rows, { runId: "r1" }, "month", NOW)).toEqual({
      amounts: { USD: 5 },
      calls: 1,
      callsWithoutPrice: 0,
    });
  });

  it("leaves out a call of another month", () => {
    const rows = [
      row({ id: "old", totalCost: 9, createdAt: new Date(2026, 10, 30, 23, 59, 59).getTime() }),
      row({ id: "new", totalCost: 1, createdAt: new Date(2026, 11, 1, 0, 0, 0).getTime() }),
    ];
    expect(spentIn(rows, {}, "month", NOW)).toEqual({
      amounts: { USD: 1 },
      calls: 1,
      callsWithoutPrice: 0,
    });
  });

  it("keeps two currencies apart and counts a call with no known price", () => {
    const rows = [
      row({ id: "usd", totalCost: 1.5, currency: "usd" }),
      row({ id: "eur", totalCost: 2, currency: "EUR" }),
      row({ id: "unknown", totalCost: 0, currency: "USD", priceKnown: false }),
    ];
    expect(spentIn(rows, {}, "month", NOW)).toEqual({
      amounts: { USD: 1.5, EUR: 2 },
      calls: 3,
      callsWithoutPrice: 1,
    });
  });

  it("a run is not cut by the month", () => {
    const rows = [
      row({ id: "old", runId: "r1", totalCost: 4, createdAt: NOW - 40 * DAY }),
      row({ id: "new", runId: "r1", totalCost: 1 }),
      row({ id: "other", runId: "r2", totalCost: 9 }),
    ];
    expect(spentIn(rows, { runId: "r1" }, "month", NOW)).toEqual({
      amounts: { USD: 5 },
      calls: 2,
      callsWithoutPrice: 0,
    });
  });
});
