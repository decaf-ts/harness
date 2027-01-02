import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { PromptStudioCompletion } from "@decaf-ts/harness-prompt-studio/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resetHarnessProcessState } from "../../server/server-support";
import { removeDir } from "../../../unit/core/tools/support";
import {
  api,
  bootPromptStudio,
  createPrompt,
  libService,
  newProject,
  prepareEnv,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-dashboard-");

interface SeedOptions {
  createdAt?: number;
  status?: string;
  provider?: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  cost?: number;
  currency?: string;
  priceKnown?: boolean;
}

describe("Prompt Studio dashboard", () => {
  let test: TestServer;
  let baseUrl = "";
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSD${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function seed(projectId: string, promptId: string, options: SeedOptions = {}): Promise<string> {
    const studio = await libService<any>("harness-prompt-studio");
    const id = `completion-${randomUUID()}`;
    const createdAt = options.createdAt ?? Date.now();
    const row = new PromptStudioCompletion({
      id,
      projectId,
      promptId,
      status: options.status ?? "done",
      provider: options.provider ?? "mock",
      model: options.model ?? "mock-model",
      params: {},
      sent: [],
      hash: `hash-${id}`,
      fragments: [],
      variables: [],
      refs: "",
      output: "answer",
      usage: {
        inputTokens: options.inputTokens ?? 0,
        outputTokens: options.outputTokens ?? 0,
      },
      ...(options.cost !== undefined ? { cost: options.cost } : {}),
      ...(options.currency !== undefined ? { currency: options.currency } : {}),
      priceKnown: options.priceKnown ?? options.cost !== undefined,
      evaluations: [],
      createdAt,
      updatedAt: createdAt,
    });
    await studio.createCompletion(row);
    return id;
  }

  async function dashboard(projectId: string): Promise<any> {
    const response = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/dashboard`);
    expect(response.status, response.text).toBe(200);
    return response.body;
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    test = await bootPromptStudio();
    baseUrl = test.baseUrl;
  });

  afterAll(async () => {
    await test?.close();
    await removeDir(env.root);
  });

  it("[C1] answers totals, days, models, providers and latest; archived counted, deleted in none", async () => {
    const projectId = await project("Totals");
    const fixture = await createPrompt(baseUrl, projectId);
    const now = Date.now();
    const archivedId = await seed(projectId, fixture.id, {
      inputTokens: 100,
      outputTokens: 20,
      cost: 0.5,
      currency: "USD",
      createdAt: now - 3000,
    });
    const archived = await api(baseUrl, "PATCH", `/prompt-studio/completions/${archivedId}`, {
      archived: true,
    });
    expect(archived.status, archived.text).toBe(200);
    const deletedId = await seed(projectId, fixture.id, {
      inputTokens: 999,
      outputTokens: 999,
      cost: 9,
      currency: "USD",
      provider: "gone-provider",
      model: "gone-model",
      createdAt: now - 1000,
    });
    const deleted = await api(baseUrl, "DELETE", `/prompt-studio/completions/${deletedId}`);
    expect(deleted.status, deleted.text).toBe(204);
    await seed(projectId, fixture.id, {
      inputTokens: 30,
      outputTokens: 5,
      cost: 0.25,
      currency: "USD",
      createdAt: now - 2000,
    });
    const body = await dashboard(projectId);
    expect(body.totals).toEqual({
      inputTokens: 130,
      outputTokens: 25,
      spend: [{ currency: "USD", cost: 0.75 }],
      completions: 2,
    });
    expect(body.days).toHaveLength(30);
    expect(
      body.days.reduce((sum: number, day: any) => sum + day.inputTokens, 0)
    ).toBe(130);
    expect(
      body.days.reduce((sum: number, day: any) => sum + day.outputTokens, 0)
    ).toBe(25);
    expect(body.models).toEqual([{ model: "mock-model", count: 2 }]);
    expect(body.providers).toEqual([{ provider: "mock", count: 2 }]);
    expect(body.latest).toBe(now - 2000);
    expect(body.unpricedCount).toBe(0);
  });

  it("[C2] counts completions grouped by model and grouped by provider", async () => {
    const projectId = await project("Groups");
    const fixture = await createPrompt(baseUrl, projectId);
    await seed(projectId, fixture.id, { provider: "p1", model: "m1" });
    await seed(projectId, fixture.id, { provider: "p1", model: "m1" });
    await seed(projectId, fixture.id, { provider: "p1", model: "m2" });
    await seed(projectId, fixture.id, { provider: "p2", model: "m2" });
    await seed(projectId, fixture.id, { provider: "p2", model: "m2" });
    await seed(projectId, fixture.id, { provider: "p2", model: "m2" });
    await seed(projectId, fixture.id, { provider: "p2", model: "m2" });
    await seed(projectId, fixture.id, { provider: "p3", model: "m3" });
    const body = await dashboard(projectId);
    expect(body.models).toEqual([
      { model: "m2", count: 5 },
      { model: "m1", count: 2 },
      { model: "m3", count: 1 },
    ]);
    expect(body.providers).toEqual([
      { provider: "p2", count: 4 },
      { provider: "p1", count: 3 },
      { provider: "p3", count: 1 },
    ]);
  });

  it("[C3] holds tokens and spend per local day for the last 30 local days across local midnight", async () => {
    const projectId = await project("Days");
    const fixture = await createPrompt(baseUrl, projectId);
    const today = new Date();
    const todayMidnight = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    ).getTime();
    const yesterday = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - 1,
      23,
      59
    );
    const justAfter = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      0,
      1
    );
    const old = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - 31,
      12,
      0
    );
    const dayKey = (date: Date): string =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate()
      ).padStart(2, "0")}`;
    await seed(projectId, fixture.id, {
      createdAt: yesterday.getTime(),
      inputTokens: 10,
      outputTokens: 1,
      cost: 1.5,
      currency: "USD",
    });
    await seed(projectId, fixture.id, {
      createdAt: Math.max(justAfter.getTime(), todayMidnight + 1),
      inputTokens: 20,
      outputTokens: 2,
      cost: 2.5,
      currency: "USD",
    });
    await seed(projectId, fixture.id, {
      createdAt: old.getTime(),
      inputTokens: 40,
      outputTokens: 4,
      cost: 4.5,
      currency: "USD",
    });
    const body = await dashboard(projectId);
    expect(body.days).toHaveLength(30);
    expect(body.days[29].day).toBe(dayKey(today));
    expect(body.days[0].day).not.toBe(dayKey(old));
    const byDay = new Map<string, any>(body.days.map((day: any) => [day.day, day]));
    const before = byDay.get(dayKey(yesterday));
    const after = byDay.get(dayKey(justAfter));
    expect(before).toBeTruthy();
    expect(after).toBeTruthy();
    expect(before).not.toBe(after);
    expect(before.inputTokens).toBe(10);
    expect(before.outputTokens).toBe(1);
    expect(before.spend).toEqual([{ currency: "USD", cost: 1.5 }]);
    expect(after.inputTokens).toBe(20);
    expect(after.outputTokens).toBe(2);
    expect(after.spend).toEqual([{ currency: "USD", cost: 2.5 }]);
    expect(byDay.has(dayKey(old))).toBe(false);
    const tokensInDays = body.days.reduce(
      (sum: number, day: any) => sum + day.inputTokens + day.outputTokens,
      0
    );
    expect(tokensInDays).toBe(33);
    const spendInDays = body.days.reduce(
      (sum: number, day: any) => sum + (day.spend[0]?.cost ?? 0),
      0
    );
    expect(spendInDays).toBe(4);
  });

  it("[C4] answers one amount and one day series per currency and never adds two currencies", async () => {
    const projectId = await project("Currencies");
    const fixture = await createPrompt(baseUrl, projectId);
    const now = Date.now();
    await seed(projectId, fixture.id, { createdAt: now, cost: 1, currency: "USD" });
    await seed(projectId, fixture.id, { createdAt: now, cost: 2, currency: "EUR" });
    await seed(projectId, fixture.id, { createdAt: now, cost: 0.5, currency: "USD" });
    const body = await dashboard(projectId);
    expect(body.totals.spend).toEqual([
      { currency: "EUR", cost: 2 },
      { currency: "USD", cost: 1.5 },
    ]);
    expect(body.spendSeries.map((series: any) => series.currency)).toEqual(["EUR", "USD"]);
    const todayPoint = new Date(now);
    const key = `${todayPoint.getFullYear()}-${String(todayPoint.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(todayPoint.getDate()).padStart(2, "0")}`;
    for (const series of body.spendSeries) {
      expect(series.points).toHaveLength(30);
      const last = series.points[29];
      expect(last.day).toBe(key);
      expect(last.cost).toBe(series.currency === "USD" ? 1.5 : 2);
    }
    const everyAmount = [
      ...body.totals.spend.map((amount: any) => amount.cost),
      ...body.days.flatMap((day: any) => day.spend.map((amount: any) => amount.cost)),
      ...body.spendSeries.flatMap((series: any) =>
        series.points.map((point: any) => point.cost)
      ),
    ];
    expect(everyAmount).not.toContain(3.5);
    expect(everyAmount).not.toContain(3);
  });

  it("[C5] completions with priceKnown false are counted apart and add nothing to spend", async () => {
    const projectId = await project("Unpriced");
    const fixture = await createPrompt(baseUrl, projectId);
    const now = Date.now();
    await seed(projectId, fixture.id, { createdAt: now, priceKnown: false });
    await seed(projectId, fixture.id, {
      createdAt: now,
      priceKnown: false,
      cost: 5,
      currency: "USD",
    });
    await seed(projectId, fixture.id, {
      createdAt: now,
      cost: 1,
      currency: "USD",
      priceKnown: true,
    });
    const body = await dashboard(projectId);
    expect(body.unpricedCount).toBe(2);
    expect(body.totals.spend).toEqual([{ currency: "USD", cost: 1 }]);
    const daySpend = body.days.flatMap((day: any) => day.spend);
    expect(daySpend).toEqual([{ currency: "USD", cost: 1 }]);
    const series = body.spendSeries;
    expect(series).toHaveLength(1);
    expect(series[0].points[29].cost).toBe(1);
  });

  it("[C6] answers 404 for an unknown project id", async () => {
    const response = await api(
      baseUrl,
      "GET",
      `/prompt-studio/projects/unknown-project-${randomUUID()}/dashboard`
    );
    expect(response.status, response.text).toBe(404);
  });
});
