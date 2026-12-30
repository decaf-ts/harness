import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Repository } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { EventBus, SESSION_EVENT_CHANNEL } from "../../../../src/backend/core/events/EventBus";
import { CostService } from "../../../../src/backend/core/cost/CostService";
import { spentIn } from "../../../../src/backend/core/cost/spent";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime();
const LAST_MONTH = new Date(2026, 10, 30, 23, 59, 59).getTime();
const FIRST_MINUTE = new Date(2026, 11, 1, 0, 0, 0).getTime();
const NEXT_MONTH = new Date(2027, 0, 1, 0, 0, 1).getTime();

interface CostUnit {
  alias: string;
  cost: CostService;
  adapter: HarnessFilesystemAdapter;
  bus: EventBus;
  close(): Promise<void>;
}

function resetCostSingleton(): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for("harness-cost")];
  if (entry) entry.instance = undefined;
}

function resetCostRepositories(): void {
  const repositories = (
    Repository as unknown as { _cache: Record<string, unknown> }
  )._cache;
  for (const key of Object.keys(repositories ?? {})) {
    delete repositories[key];
  }
}

async function boot(root: string, alias: string): Promise<CostUnit> {
  resetCostSingleton();
  resetCostRepositories();
  const adapter = new HarnessFilesystemAdapter(
    { user: "harness", rootDir: join(root, "data"), watch: false },
    alias
  );
  await adapter.initialize();
  Adapter.setCurrent(alias);
  const bus = new EventBus();
  bus.clear();
  const cost = new CostService();
  cost.initialize({ bus, alias });
  cost.registerPrice("mock", "mock-model", {
    inputPerMillion: 1,
    outputPerMillion: 0,
    currency: "USD",
  });
  return {
    alias,
    cost,
    adapter,
    bus,
    async close(): Promise<void> {
      await cost.dispose();
      await adapter.shutdown();
      Adapter.unregister(alias);
      resetCostSingleton();
      resetCostRepositories();
      bus.clear();
    },
  };
}

function record(
  cost: CostService,
  id: string,
  inputTokens: number,
  createdAt: number
): void {
  cost.record({
    id,
    provider: "mock",
    model: "mock-model",
    projectId: "p1",
    usage: { inputTokens, outputTokens: 0 },
    createdAt,
  });
}

describe("spentIn over stored calls (integration)", () => {
  let root: string;
  let alias: string;
  let unit: CostUnit;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "harness-spend-month-"));
    alias = `spend-month-${randomUUID()}`;
    unit = await boot(root, alias);
  });

  afterEach(async () => {
    await unit?.close();
    await rm(root, { recursive: true, force: true });
  });

  it("the sum is of the present month after a restart", async () => {
    record(unit.cost, "this-month", 1_000_000, NOW);
    record(unit.cost, "last-month", 5_000_000, LAST_MONTH);
    await unit.close();

    unit = await boot(root, alias);
    const rows = await unit.cost.all();
    expect(spentIn(rows, {}, "month", NOW)).toEqual({
      amounts: { USD: 1 },
      calls: 1,
      callsWithoutPrice: 0,
    });
  });

  it("a call of the last day of the month before is out and one of the first minute is in", async () => {
    record(unit.cost, "before", 3_000_000, LAST_MONTH);
    record(unit.cost, "first", 2_000_000, FIRST_MINUTE);
    const rows = await unit.cost.all();
    expect(spentIn(rows, {}, "month", NOW)).toEqual({
      amounts: { USD: 2 },
      calls: 1,
      callsWithoutPrice: 0,
    });
  });

  it("a new month begins at zero", async () => {
    record(unit.cost, "december", 4_000_000, NOW);
    const rows = await unit.cost.all();
    const next = spentIn(rows, {}, "month", NEXT_MONTH);
    expect(next.calls).toBe(0);
    expect(next.amounts.USD ?? 0).toBe(0);
  });

  it("two calls at the same time are both in, and a repeated event once", async () => {
    const at = NOW + 5_000;
    const event = (id: string, tokens: number) =>
      ({
        id,
        sessionId: "s1",
        type: "assistant/message",
        ts: at,
        payload: {
          provider: "mock",
          projectId: "p1",
          message: { model: "mock-model" },
          usage: { inputTokens: tokens, outputTokens: 0 },
        },
      }) as any;
    await Promise.all([
      unit.bus.dispatch(SESSION_EVENT_CHANNEL, event("same-one", 1_000_000)),
      unit.bus.dispatch(SESSION_EVENT_CHANNEL, event("same-two", 2_000_000)),
    ]);
    const repeated = event("event-1", 3_000_000);
    await unit.bus.dispatch(SESSION_EVENT_CHANNEL, repeated);
    await unit.bus.dispatch(SESSION_EVENT_CHANNEL, repeated);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const rows = await unit.cost.all();
    expect(rows.filter((row) => row.id === "event-1")).toHaveLength(1);
    expect(spentIn(rows, {}, "month", NOW)).toEqual({
      amounts: { USD: 6 },
      calls: 3,
      callsWithoutPrice: 0,
    });
  });
});
