/**
 * @module harness/tests/unit/core/cost/groups
 * @summary The sums the server makes: four hundred calls with a fixed seed, equal or not, added up into
 * groups in the shape of a call. Every sum of `helpers/attribution.ts`, `summarizeCostRows` and
 * `spendCharts` answers the same over the groups as over the calls.
 */
import "reflect-metadata";
import type { CostRow } from "../../../../src/backend/core/cost/CostRow";
import { CostService } from "../../../../src/backend/core/cost/CostService";
import { foldGroups } from "../../../../src/backend/core/cost/days";
import {
  attributionOf,
  breakdownOf,
  drilldownOf,
  projectedSpend,
  spendHasUnknownPrice,
  spendWithin,
  tokenTotals,
  type DrillNode,
} from "../../../../plugins/usage/src/ui/helpers/attribution";
import { spendCharts } from "../../../../plugins/usage/src/ui/helpers/charts";
import {
  summarizeCostRows,
  type HarnessCostRow,
} from "../../../../plugins/core/src/ui/api/cost-types";
import { describe, expect, it } from "vitest";

/** Deterministic generator (mulberry32): the same four hundred calls on every run. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PROVIDERS: Array<[string, string]> = [
  ["openai", "gpt-4o"],
  ["anthropic", "claude"],
  ["mock", "mock-model"],
];
const PROJECTS = ["proj-a", "proj-b", "proj-c"];
const CURRENCIES = ["USD", "EUR"];

/** Four hundred calls over five days, in the order the server reads them: oldest first, then by id. */
function makeCalls(): CostRow[] {
  const random = seeded(15);
  const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)];
  const rows: CostRow[] = [];
  for (let index = 0; index < 400; index += 1) {
    const day = Math.floor(random() * 5);
    const at = new Date(
      2026,
      5,
      10 + day,
      Math.floor(random() * 24),
      Math.floor(random() * 60),
      Math.floor(random() * 60)
    ).getTime();
    const [provider, model] = pick(PROVIDERS);
    const priceKnown = random() > 0.2;
    const totalCost = Math.round(random() * 100_000) / 10_000;
    rows.push({
      id: `call-${String(index).padStart(3, "0")}`,
      projectId: random() > 0.15 ? pick(PROJECTS) : undefined,
      taskId: random() > 0.3 ? `task-${1 + Math.floor(random() * 2)}` : undefined,
      agentId: random() > 0.35 ? `agent-${1 + Math.floor(random() * 3)}` : undefined,
      provider,
      model,
      inputTokens: Math.floor(random() * 5_000),
      outputTokens: Math.floor(random() * 2_000),
      cacheReadTokens: random() > 0.4 ? Math.floor(random() * 1_000) : undefined,
      cacheWriteTokens: random() > 0.6 ? Math.floor(random() * 500) : undefined,
      totalCost: priceKnown || random() > 0.4 ? totalCost : 0,
      currency: pick(CURRENCIES),
      priceKnown,
      createdAt: at,
    } as unknown as CostRow);
  }
  return rows.sort(
    (left, right) => left.createdAt - right.createdAt || (left.id < right.id ? -1 : 1)
  );
}

const CALLS = makeCalls();
const GROUPS = foldGroups(CALLS) as unknown as readonly HarnessCostRow[];
const NOW = new Date(2026, 5, 12, 12, 0, 0);

/** The rows without the fields compared with a tolerance. */
function without<T extends object>(rows: readonly T[], ...keys: (keyof T)[]): Array<Record<string, unknown>> {
  return rows.map((row) =>
    Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key as keyof T)))
  );
}

function expectSameDrill(
  actual: readonly DrillNode[],
  expected: readonly DrillNode[]
): void {
  expect(actual.map(({ key, label, currency, calls, hasUnknownPrice }) => ({ key, label, currency, calls, hasUnknownPrice })))
    .toEqual(expected.map(({ key, label, currency, calls, hasUnknownPrice }) => ({ key, label, currency, calls, hasUnknownPrice })));
  actual.forEach((node, index) => {
    expect(node.cost).toBeCloseTo(expected[index].cost, 6);
    expectSameDrill(node.children, expected[index].children);
  });
}

describe("the groups of the saved calls", () => {
  it("add up every call once and stay fewer than the calls", () => {
    expect(CALLS).toHaveLength(400);
    expect(GROUPS.length).toBeGreaterThan(1);
    expect(GROUPS.length).toBeLessThan(CALLS.length);
    expect(GROUPS.reduce((total, group) => total + (group.calls ?? 0), 0)).toBe(400);
    const sums = (rows: readonly HarnessCostRow[]) => ({
      input: rows.reduce((total, row) => total + row.inputTokens, 0),
      output: rows.reduce((total, row) => total + row.outputTokens, 0),
      cache: rows.reduce((total, row) => total + (row.cacheReadTokens ?? 0) + (row.cacheWriteTokens ?? 0), 0),
    });
    expect(sums(GROUPS)).toEqual(sums(CALLS));
  });

  it("keeps the moment of the last call of each group, for the day it is put in", () => {
    for (const group of GROUPS as unknown as Array<{
      createdAt: number;
      calls: number;
      projectId?: string;
      taskId?: string;
      agentId?: string;
      provider: string;
      model: string;
      currency: string;
      priceKnown: boolean;
    }>) {
      const added = CALLS.filter(
        (row) =>
          row.projectId === group.projectId &&
          row.taskId === group.taskId &&
          row.agentId === group.agentId &&
          row.provider === group.provider &&
          row.model === group.model &&
          row.currency === group.currency &&
          (row.priceKnown !== false) === group.priceKnown &&
          new Date(row.createdAt).toDateString() === new Date(group.createdAt).toDateString()
      );
      expect(added).toHaveLength(group.calls);
      expect(group.createdAt).toBe(Math.max(...added.map((row) => row.createdAt)));
    }
  });

  it("adds the tokens the same", () => {
    expect(tokenTotals(GROUPS)).toEqual(tokenTotals(CALLS));
  });

  it("adds the spend of today and of this month the same", () => {
    for (const scope of ["day", "month"] as const) {
      expect(spendWithin(GROUPS, scope, NOW)).toBeCloseTo(spendWithin(CALLS, scope, NOW), 6);
      expect(spendHasUnknownPrice(GROUPS, scope, NOW)).toBe(spendHasUnknownPrice(CALLS, scope, NOW));
    }
    expect(projectedSpend(spendWithin(GROUPS, "month", NOW), NOW)).toBeCloseTo(
      projectedSpend(spendWithin(CALLS, "month", NOW), NOW),
      6
    );
  });

  it("groups the attribution the same", () => {
    const actual = attributionOf(GROUPS);
    const expected = attributionOf(CALLS);
    expect(without(actual, "cost")).toEqual(without(expected, "cost"));
    actual.forEach((row, index) => expect(row.cost).toBeCloseTo(expected[index].cost, 6));
  });

  it("ranks the projects and models the same", () => {
    for (const field of ["projectId", "model"] as const) {
      const actual = breakdownOf(GROUPS, field);
      const expected = breakdownOf(CALLS, field);
      expect(without(actual, "cost")).toEqual(without(expected, "cost"));
      actual.forEach((row, index) => expect(row.cost).toBeCloseTo(expected[index].cost, 6));
    }
  });

  it("builds the project, task and agent tree the same", () => {
    expectSameDrill(drilldownOf(GROUPS), drilldownOf(CALLS));
  });

  it("summarizes the totals of each currency the same", () => {
    const actual = summarizeCostRows(GROUPS);
    const expected = summarizeCostRows(CALLS);
    expect(without(actual, "totalCost")).toEqual(without(expected, "totalCost"));
    actual.forEach((total, index) => expect(total.totalCost).toBeCloseTo(expected[index].totalCost, 6));
  });

  it("draws the charts the same, by day, month and quarter, with and without the projects", () => {
    for (const scope of ["day", "month", "quarter"] as const) {
      for (const byProject of [false, true]) {
        const actual = spendCharts(GROUPS, scope, byProject, "en");
        const expected = spendCharts(CALLS, scope, byProject, "en");
        expect(actual.map(({ currency, points }) => ({ currency, keys: points.map(({ label, project }) => ({ label, project })) }))).toEqual(
          expected.map(({ currency, points }) => ({ currency, keys: points.map(({ label, project }) => ({ label, project })) }))
        );
        actual.forEach((chart, c) =>
          chart.points.forEach((point, p) =>
            expect(point.cost).toBeCloseTo(expected[c].points[p].cost, 5)
          )
        );
      }
    }
  });
});

describe("the cost service with cost tracking off", () => {
  it("answers no groups and no page, and still refuses a bad request", async () => {
    const service = new CostService();
    expect(await service.groups("2026-06-10", "2026-06-10")).toEqual([]);
    expect(await service.page("2026-06-10", "2026-06-10", 1, 50)).toEqual({ rows: [], total: 0 });
    await expect(service.page("2026-02-30", "2026-06-10", 1, 50)).rejects.toMatchObject({ code: 400 });
    await expect(service.page("2026-06-10", "2026-06-10", 1, 601)).rejects.toMatchObject({ code: 400 });
    await expect(service.page("2026-06-10", "2026-06-10", 0, 50)).rejects.toMatchObject({ code: 400 });
  });
});

describe("the money the cache saved", () => {
  const at = new Date(2026, 5, 10, 12, 0, 0).getTime();
  const call = (id: string, cacheReadTokens: number, priceSnapshot?: Record<string, number | string>): CostRow =>
    ({
      id,
      provider: "openai",
      model: "gpt-4o",
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens,
      cacheWriteTokens: 0,
      totalCost: 0,
      currency: "USD",
      priceKnown: true,
      priceSnapshot,
      createdAt: at,
    } as unknown as CostRow);

  it("the money the cache saved, only with both prices known", () => {
    const saved = foldGroups([
      call("full", 1_000_000, { inputPerMillion: 10, cacheReadPerMillion: 2 }),
    ]);
    expect(saved[0].cacheSaved).toBeCloseTo(8, 6);
    const missing = foldGroups([call("no-read-rate", 1_000_000, { inputPerMillion: 10 })]);
    expect(missing[0].cacheSaved).toBe(0);
    const missingInput = foldGroups([call("no-input-rate", 1_000_000, { cacheReadPerMillion: 2 })]);
    expect(missingInput[0].cacheSaved).toBe(0);
    const none = foldGroups([call("snapshotless", 1_000_000)]);
    expect(none[0].cacheSaved).toBe(0);
    const inverted = foldGroups([
      call("inverted", 1_000_000, { inputPerMillion: 2, cacheReadPerMillion: 10 }),
    ]);
    expect(inverted[0].cacheSaved).toBe(0);
  });
});
