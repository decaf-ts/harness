import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  defaultBudgetLayer,
  type BudgetLayer,
  type PersistedBudgetState,
} from "../../../src/backend/server/models/budget.model";
import {
  BudgetService,
  type BudgetCostSource,
  type BudgetServiceDeps,
} from "../../../src/backend/server/services/BudgetService";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import { describe, vi, type Mock } from "vitest";

vi.setConfig({ testTimeout: 20000, hookTimeout: 20000 });

interface FakeCostRow {
  id?: string;
  projectId?: string;
  taskId?: string;
  sessionId?: string;
  provider?: string;
  totalCost?: number;
  currency?: string;
  inputTokens?: number;
  outputTokens?: number;
  priceKnown?: boolean;
  createdAt?: number;
}

interface BudgetHarness {
  service: BudgetService;
  values: Record<string, any>;
  update: Mock;
  setValues(next: Record<string, any>): void;
  setRows(next: FakeCostRow[]): void;
  setTotals(next: { totalCost: number; currency: string }): void;
  reads: number;
}

function costSource(
  rowsRef: () => FakeCostRow[],
  totalsRef: () => { totalCost: number; currency: string },
  onRead?: () => void
): BudgetCostSource {
  const mapped = () => {
    if (onRead) onRead();
    return rowsRef().map((row, index) => ({
      id: row.id ?? `row-${index}`,
      projectId: row.projectId,
      taskId: row.taskId,
      sessionId: row.sessionId,
      provider: row.provider ?? "unknown",
      totalCost: row.totalCost ?? 0,
      currency: row.currency ?? "USD",
      inputTokens: row.inputTokens ?? 0,
      outputTokens: row.outputTokens ?? 0,
      priceKnown: row.priceKnown ?? true,
      createdAt: row.createdAt ?? Date.now(),
    })) as any;
  };
  return {
    rows: mapped,
    all: async () => mapped(),
    totals: () =>
      ({
        ...totalsRef(),
        inputTokens: 0,
        outputTokens: 0,
        calls: rowsRef().length,
      }) as any,
  } as BudgetCostSource;
}

function harness(
  options: {
    values?: Record<string, any>;
    rows?: FakeCostRow[];
    totals?: { totalCost: number; currency: string };
    withCost?: boolean;
    now?: () => number;
  } = {}
): BudgetHarness {
  let values = options.values ?? {};
  let rows = options.rows ?? [];
  let totals = options.totals ?? { totalCost: 0, currency: "USD" };
  let reads = 0;
  const withCost = options.withCost !== false;

  const update = vi.fn(async (patch: Record<string, any>) => {
    values = { ...values, ...(patch ?? {}) };
    return { id: "global", values, updatedAt: new Date() };
  });

  const deps: BudgetServiceDeps = {
    ...(options.now ? { now: options.now } : {}),
    settings: {
      get: async () => ({ id: "global", values, updatedAt: new Date() }),
      update,
    },
    cost: withCost
      ? () =>
          costSource(
            () => rows,
            () => totals,
            () => {
              reads += 1;
            }
          )
      : () => undefined,
  };

  return {
    service: new BudgetService(deps),
    get values() {
      return values;
    },
    update,
    setValues(next) {
      values = next;
    },
    setRows(next) {
      rows = next;
    },
    setTotals(next) {
      totals = next;
    },
    get reads() {
      return reads;
    },
  };
}

function layer(overrides: Partial<BudgetLayer> = {}): BudgetLayer {
  return { ...defaultBudgetLayer(), ...overrides };
}

function budgetState(
  overrides: Partial<PersistedBudgetState> = {}
): PersistedBudgetState {
  return { company: null, projects: {}, ...overrides };
}

async function rejection(
  promise: Promise<unknown>
): Promise<{ thrown: boolean; code?: number; message?: string }> {
  try {
    await promise;
    return { thrown: false };
  } catch (error: any) {
    return {
      thrown: true,
      code: error?.code,
      message: String(error?.message ?? error),
    };
  }
}

describe("BudgetService unit", () => {
  const reporter = installReporter("unit-server-budget-service");

  void itReportsOnFailure(
    "reads the documented default view when no budget is persisted",
    async () => {
      const report = newReport();
      const unit = harness();

      const view = await unit.service.get();

      report.assertToBe("company", view.scope, "default scope");
      report.assertToBe(null, view.projectId, "default projectId");
      report.assertToBe(0, view.limit, "default limit");
      report.assertToBe("USD", view.currency, "default currency");
      report.assertToBe(0.8, view.warningThreshold, "default warningThreshold");
      report.assertToBe(1, view.hardStopThreshold, "default hardStopThreshold");
      report.assertToEqual({}, view.providerCaps, "default providerCaps");
      report.assertToBe(0, view.spent, "default spent");
      report.assertToBe("USD", view.spentCurrency, "default spentCurrency");
      report.assertToBe(0, view.warningAt, "default warningAt");
      report.assertToBe(0, view.hardStopAt, "default hardStopAt");
      report.assertToBe(0, view.usageRatio, "default usageRatio");
      report.assertToBe("unset", view.state, "default state");
      report.assertToEqual([], view.providerUsage, "default providerUsage");
      report.assertToBe(null, view.updatedAt, "default updatedAt");

      await submitReport(reporter, report, { status: 200, data: view });
    }
  );

  void itReportsOnFailure(
    "adds company and project spend from all() rows, filtered by projectId",
    async () => {
      const report = newReport();
      const unit = harness({
        rows: [
          { projectId: "alpha", provider: "p1", totalCost: 4, currency: "USD" },
          { projectId: "beta", provider: "p2", totalCost: 6, currency: "USD" },
        ],
        totals: { totalCost: 25, currency: "USD" },
      });

      const company = await unit.service.get();
      report.assertToBe(10, company.spent, "company spend comes from all() rows");
      report.assertToBe(0, company.limit, "company limit still default");
      report.assertToBe("unset", company.state, "company state unset at limit 0");

      const alpha = await unit.service.get({ scope: "project", projectId: "alpha" });
      report.assertToBe("project", alpha.scope, "project scope");
      report.assertToBe("alpha", alpha.projectId, "project id echo");
      report.assertToBe(4, alpha.spent, "project spend comes from filtered rows");
      report.assertToBe("USD", alpha.spentCurrency, "project currency from row");

      const beta = await unit.service.get({ scopeId: "beta" });
      report.assertToBe("project", beta.scope, "scopeId aliases projectId");
      report.assertToBe(6, beta.spent, "second project filtered spend");

      await unit.service.update({ scope: "project", projectId: "alpha", limit: 10, currency: "USD" });
      const companyAfter = await unit.service.get();
      report.assertToBe(
        0,
        companyAfter.limit,
        "project write leaves the company layer untouched"
      );
      report.assertToBe(
        null,
        (unit.values.budget as PersistedBudgetState).company,
        "company layer stays null after a project write"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { company: companyAfter, alpha, beta },
      });
    }
  );

  void itReportsOnFailure(
    "groups providerUsage with cap echo and per-provider ratio and state",
    async () => {
      const report = newReport();
      const unit = harness({
        values: {
          budget: budgetState({
            company: layer({
              limit: 100,
              warningThreshold: 0.5,
              hardStopThreshold: 0.9,
              providerCaps: { alpha: 10, beta: 0, gamma: 20 },
            }),
          }),
        },
        rows: [
          { provider: "alpha", totalCost: 4, currency: "USD" },
          { provider: "beta", totalCost: 3, currency: "USD" },
          { provider: "gamma", totalCost: 25, currency: "USD" },
          { provider: "delta", totalCost: 2, currency: "USD" },
        ],
        totals: { totalCost: 34, currency: "USD" },
      });

      const view = await unit.service.get();
      report.assertToEqual(
        ["alpha", "beta", "delta", "gamma"],
        view.providerUsage.map((entry) => entry.provider),
        "providerUsage is sorted by provider id"
      );

      const alpha = view.providerUsage.find((entry) => entry.provider === "alpha")!;
      report.assertToBe(10, alpha.cap, "alpha cap echoed");
      report.assertToBe(4, alpha.spent, "alpha spent grouped");
      report.assertToBe(0.4, alpha.usageRatio, "alpha ratio");
      report.assertToBe("ok", alpha.state, "alpha state ok");
      report.assertToBe("USD", alpha.currency, "alpha currency");

      const beta = view.providerUsage.find((entry) => entry.provider === "beta")!;
      report.assertToBe(0, beta.cap, "beta zero cap");
      report.assertToBe(null, beta.usageRatio, "zero cap has no ratio");
      report.assertToBe("hard-stop", beta.state, "zero cap with spend is hard-stop");

      const gamma = view.providerUsage.find((entry) => entry.provider === "gamma")!;
      report.assertToBe(20, gamma.cap, "gamma cap echoed");
      report.assertToBe(1.25, gamma.usageRatio, "gamma ratio");
      report.assertToBe("hard-stop", gamma.state, "gamma overspent");

      const delta = view.providerUsage.find((entry) => entry.provider === "delta")!;
      report.assertToBe(null, delta.cap, "uncapped provider has null cap");
      report.assertToBe(null, delta.usageRatio, "uncapped provider has null ratio");
      report.assertToBe("unset", delta.state, "uncapped provider state unset");

      report.assertToBe(34, view.spent, "company spend");
      report.assertToBe(0.34, view.usageRatio, "company usage ratio");
      report.assertToBe("ok", view.state, "company state");

      await submitReport(reporter, report, { status: 200, data: view });
    }
  );

  void itReportsOnFailure(
    "rejects a non-object or array update body with a 400 ValidationError",
    async () => {
      const report = newReport();
      const unit = harness();

      for (const [label, body] of [
        ["null", null],
        ["array", [1, 2]],
        ["string", "nope"],
        ["number", 42],
      ] as const) {
        const result = await rejection(unit.service.update(body));
        report.assertToBe(true, result.thrown, `${label} body rejected`);
        report.assertToBe(400, result.code, `${label} body status`);
        report.assertToContain(result.message, "ValidationError", `${label} body name`);
      }
      report.assertToBe(0, unit.update.mock.calls.length, "no persistence attempted");

      await submitReport(reporter, report, { status: 400, data: {} });
    }
  );

  void itReportsOnFailure(
    "requires a positive finite limit",
    async () => {
      const report = newReport();

      for (const [label, limit] of [
        ["zero", 0],
        ["negative", -5],
        ["NaN", Number.NaN],
        ["Infinity", Number.POSITIVE_INFINITY],
        ["string", "5"],
        ["missing", undefined],
      ] as const) {
        const unit = harness();
        const result = await rejection(
          unit.service.update({ limit, currency: "USD" })
        );
        report.assertToBe(true, result.thrown, `${label} limit rejected`);
        report.assertToBe(400, result.code, `${label} limit status`);
        report.assertToBe(0, unit.update.mock.calls.length, `${label} not persisted`);
      }

      const unit = harness();
      const accepted = await unit.service.update({ limit: 12.5, currency: "USD" });
      report.assertToBe(12.5, accepted.limit, "positive limit accepted");
      report.assertToBe(1, unit.update.mock.calls.length, "accepted update persists");

      await submitReport(reporter, report, { status: 400, data: {} });
    }
  );

  void itReportsOnFailure(
    "requires a three-letter currency and normalizes it to uppercase",
    async () => {
      const report = newReport();

      for (const [label, currency] of [
        ["two letters", "US"],
        ["four letters", "USDX"],
        ["digits", "1SD"],
        ["missing", undefined],
        ["empty", "  "],
      ] as const) {
        const unit = harness();
        const result = await rejection(unit.service.update({ limit: 10, currency }));
        report.assertToBe(true, result.thrown, `${label} currency rejected`);
        report.assertToBe(400, result.code, `${label} currency status`);
      }

      const unit = harness();
      const lower = await unit.service.update({ limit: 10, currency: "usd" });
      report.assertToBe("USD", lower.currency, "lowercase currency normalized");
      const persisted = (unit.values.budget as PersistedBudgetState).company!;
      report.assertToBe("USD", persisted.currency, "normalized currency persisted");

      const mixed = await unit.service.update({ limit: 10, currency: " eUr " });
      report.assertToBe("EUR", mixed.currency, "trimmed mixed-case currency normalized");

      await submitReport(reporter, report, { status: 200, data: lower });
    }
  );

  void itReportsOnFailure(
    "validates warning/hard-stop thresholds and the ordering between them",
    async () => {
      const report = newReport();

      for (const [label, input] of [
        ["zero warning", { limit: 10, currency: "USD", warningThreshold: 0 }],
        ["negative warning", { limit: 10, currency: "USD", warningThreshold: -0.2 }],
        ["zero hard-stop", { limit: 10, currency: "USD", hardStopThreshold: 0 }],
        ["NaN warning", { limit: 10, currency: "USD", warningThreshold: Number.NaN }],
        [
          "warning above hard-stop",
          { limit: 10, currency: "USD", warningThreshold: 0.9, hardStopThreshold: 0.5 },
        ],
      ] as const) {
        const unit = harness();
        const result = await rejection(unit.service.update(input as any));
        report.assertToBe(true, result.thrown, `${label} rejected`);
        report.assertToBe(400, result.code, `${label} status`);
      }

      const unit = harness();
      const equal = await unit.service.update({
        limit: 10,
        currency: "USD",
        warningThreshold: 0.5,
        hardStopThreshold: 0.5,
      });
      report.assertToBe(0.5, equal.warningThreshold, "equal thresholds allowed");
      report.assertToBe(0.5, equal.hardStopThreshold, "equal hard-stop kept");

      const omitted = await unit.service.update({
        limit: 20,
        currency: "USD",
      });
      report.assertToBe(0.5, omitted.warningThreshold, "omitted warning keeps layer value");
      report.assertToBe(0.5, omitted.hardStopThreshold, "omitted hard-stop keeps layer value");

      await submitReport(reporter, report, { status: 200, data: equal });
    }
  );

  void itReportsOnFailure(
    "validates providerCaps and preserves existing caps when omitted",
    async () => {
      const report = newReport();

      for (const [label, caps] of [
        ["negative", { alpha: -1 }],
        ["NaN", { alpha: Number.NaN }],
        ["string", { alpha: "5" }],
        ["empty key", { "  ": 5 }],
        ["array", [1, 2]],
        ["null", null],
      ] as const) {
        const unit = harness();
        const result = await rejection(
          unit.service.update({ limit: 10, currency: "USD", providerCaps: caps })
        );
        report.assertToBe(true, result.thrown, `${label} providerCaps rejected`);
        report.assertToBe(400, result.code, `${label} providerCaps status`);
      }

      const unit = harness();
      const set = await unit.service.update({
        limit: 10,
        currency: "USD",
        providerCaps: { alpha: 0, beta: 4.5 },
      });
      report.assertToEqual({ alpha: 0, beta: 4.5 }, set.providerCaps, "caps accepted");
      const kept = await unit.service.update({ limit: 11, currency: "USD" });
      report.assertToEqual(
        { alpha: 0, beta: 4.5 },
        kept.providerCaps,
        "omitted caps keep existing layer caps"
      );

      await submitReport(reporter, report, { status: 200, data: kept });
    }
  );

  void itReportsOnFailure(
    "rejects an unknown scope and project scope without a projectId",
    async () => {
      const report = newReport();
      const unit = harness();

      for (const [label, input] of [
        ["unknown scope", { scope: "team", limit: 10, currency: "USD" }],
        ["project without id", { scope: "project", limit: 10, currency: "USD" }],
        ["project empty id", { scope: "project", projectId: "  ", limit: 10, currency: "USD" }],
      ] as const) {
        const result = await rejection(unit.service.update(input as any));
        report.assertToBe(true, result.thrown, `${label} rejected`);
        report.assertToBe(400, result.code, `${label} status`);
        report.assertToContain(result.message, "ValidationError", `${label} name`);
      }

      for (const [label, input] of [
        ["unknown scope", { scope: "team" }],
        ["project without id", { scope: "project" }],
      ] as const) {
        const read = await rejection(unit.service.get(input as any));
        report.assertToBe(true, read.thrown, `get ${label} rejected`);
        report.assertToBe(400, read.code, `get ${label} status`);
      }
      report.assertToBe(0, unit.update.mock.calls.length, "nothing persisted");

      await submitReport(reporter, report, { status: 400, data: {} });
    }
  );

  void itReportsOnFailure(
    "persists { budget } through settings.update and preserves every other layer",
    async () => {
      const report = newReport();
      const company = layer({ limit: 50, currency: "EUR", providerCaps: { a: 1 } });
      const other = layer({ limit: 5, currency: "GBP" });
      const unit = harness({
        values: {
          guard: "auto",
          logging: { level: "info" },
          budget: budgetState({ company, projects: { other } }),
        },
      });

      await unit.service.update({ scope: "project", projectId: "proj-1", limit: 20, currency: "usd" });

      report.assertToBe(1, unit.update.mock.calls.length, "one persistence write");
      const patch = unit.update.mock.calls[0][0];
      report.assertToEqual(["budget"], Object.keys(patch), "only budget is patched");
      report.assertToBe("auto", unit.values.guard, "other settings key preserved");
      report.assertToEqual({ level: "info" }, unit.values.logging, "nested settings preserved");

      const state = unit.values.budget as PersistedBudgetState;
      report.assertToEqual(company, state.company, "company layer preserved");
      report.assertToEqual(other, state.projects.other, "other project layer preserved");
      report.assertToBe(20, state.projects["proj-1"].limit, "new project layer written");
      report.assertToBe("USD", state.projects["proj-1"].currency, "default currency carried");
      report.assertToBe("string", typeof state.projects["proj-1"].updatedAt, "updatedAt stamped");

      await unit.service.update({ scope: "company", limit: 70, currency: "USD" });
      const after = unit.values.budget as PersistedBudgetState;
      report.assertToBe(70, after.company!.limit, "company layer updated");
      report.assertToBe(20, after.projects["proj-1"].limit, "project layer preserved after company write");

      await submitReport(reporter, report, { status: 200, data: after });
    }
  );

  void itReportsOnFailure(
    "transitions between unset, ok, warning, and hard-stop states",
    async () => {
      const report = newReport();
      const unit = harness({
        values: {
          budget: budgetState({
            company: layer({ limit: 100, warningThreshold: 0.8, hardStopThreshold: 1 }),
          }),
        },
        totals: { totalCost: 0, currency: "USD" },
      });

      const unset = await unit.service.update({ limit: 0, currency: "USD" }).then(
        () => undefined,
        (error) => error
      );
      report.assertToBe(400, (unset as any)?.code, "update cannot set limit 0");

      unit.setValues({ budget: budgetState({ company: layer({ limit: 0 }) }) });
      const unsetView = await unit.service.get();
      report.assertToBe("unset", unsetView.state, "limit 0 is unset");
      report.assertToBe(0, unsetView.usageRatio, "limit 0 usage ratio is 0");

      unit.setValues({
        budget: budgetState({
          company: layer({ limit: 100, warningThreshold: 0.8, hardStopThreshold: 1 }),
        }),
      });
      unit.setRows([{ totalCost: 50, currency: "USD" }]);
      report.assertToBe("ok", (await unit.service.get()).state, "below warning is ok");

      unit.setRows([{ totalCost: 80, currency: "USD" }]);
      const warning = await unit.service.get();
      report.assertToBe("warning", warning.state, "at warning threshold is warning");
      report.assertToBe(0.8, warning.usageRatio, "warning usage ratio");
      report.assertToBe(80, warning.warningAt, "warningAt");

      unit.setRows([{ totalCost: 100, currency: "USD" }]);
      const hard = await unit.service.get();
      report.assertToBe("hard-stop", hard.state, "at hard-stop threshold is hard-stop");
      report.assertToBe(1, hard.usageRatio, "hard-stop usage ratio");
      report.assertToBe(100, hard.hardStopAt, "hardStopAt");

      unit.setRows([{ totalCost: 250, currency: "USD" }]);
      report.assertToBe(
        "hard-stop",
        (await unit.service.get()).state,
        "above hard-stop stays hard-stop"
      );

      await submitReport(reporter, report, { status: 200, data: hard });
    }
  );
});

function taskView(overrides: Record<string, any> & { id: string }): any {
  return {
    title: overrides.id,
    createdAt: 0,
    ...overrides,
  };
}

describe("BudgetService.check (unit)", () => {
  it("returns nothing and reads no row when no cap is set", async () => {
    const unit = harness({ rows: [{ provider: "mock", totalCost: 50 }] });
    const answer = await unit.service.check({ provider: "mock" });
    expect(answer).toBeUndefined();
    expect(unit.reads).toBe(0);
  });

  it("checks a task money cap one below and at the limit", async () => {
    const task = taskView({ id: "t1", title: "Login", budgetUsd: 1 });
    const below = harness({ rows: [{ taskId: "t1", totalCost: 0.99 }] });
    expect(
      await below.service.check({ task, tasks: [task] })
    ).toBeUndefined();
    const at = harness({ rows: [{ taskId: "t1", totalCost: 1.01 }] });
    expect(await at.service.check({ task, tasks: [task] })).toEqual({
      cap: "task",
      name: "Login",
      spent: 1.01,
      limit: 1,
      unit: "money",
      currency: "USD",
      priceUnknown: false,
    });
  });

  it("checks a task token cap one below and at the limit", async () => {
    const task = taskView({ id: "t1", title: "Login", budgetTokens: 100 });
    const below = harness({
      rows: [{ taskId: "t1", inputTokens: 60, outputTokens: 39 }],
    });
    expect(
      await below.service.check({ task, tasks: [task] })
    ).toBeUndefined();
    const at = harness({
      rows: [{ taskId: "t1", inputTokens: 60, outputTokens: 40 }],
    });
    expect(await at.service.check({ task, tasks: [task] })).toEqual({
      cap: "task",
      name: "Login",
      spent: 100,
      limit: 100,
      unit: "tokens",
      priceUnknown: false,
    });
  });

  it("tokens still count when the price is unknown", async () => {
    const task = taskView({ id: "t1", title: "Login", budgetTokens: 100 });
    const unit = harness({
      rows: [
        {
          taskId: "t1",
          inputTokens: 100,
          outputTokens: 0,
          priceKnown: false,
        },
      ],
    });
    expect(await unit.service.check({ task, tasks: [task] })).toEqual({
      cap: "task",
      name: "Login",
      spent: 100,
      limit: 100,
      unit: "tokens",
      priceUnknown: true,
    });
  });

  it("counts the rows of the subtree and of the lead under the task", async () => {
    const root = taskView({
      id: "root",
      title: "Root",
      sessionId: "lead",
      budgetUsd: 10,
    });
    const child = taskView({ id: "child", parentId: "root" });
    const tasks = [root, child];
    const unit = harness({
      rows: [
        { sessionId: "lead", totalCost: 4 },
        { taskId: "child", totalCost: 6 },
      ],
    });
    expect(await unit.service.check({ task: root, tasks })).toEqual({
      cap: "task",
      name: "Root",
      spent: 10,
      limit: 10,
      unit: "money",
      currency: "USD",
      priceUnknown: false,
    });
  });

  it("the cap of a task above stops the one below", async () => {
    const root = taskView({
      id: "root",
      title: "Root",
      sessionId: "lead",
      budgetUsd: 5,
    });
    const child = taskView({ id: "child", parentId: "root" });
    const unit = harness({ rows: [{ taskId: "child", totalCost: 5 }] });
    expect(
      await unit.service.check({ task: child, tasks: [root, child] })
    ).toEqual({
      cap: "task",
      name: "Root",
      spent: 5,
      limit: 5,
      unit: "money",
      currency: "USD",
      priceUnknown: false,
    });
  });

  it("checks a provider cap one below and at the limit, the company before the project", async () => {
    const values = {
      budget: budgetState({
        company: layer({ providerCaps: { mock: 10 } }),
        projects: {
          "proj-1": layer({ providerCaps: { mock: 5 } }),
        },
      }),
    };
    const below = harness({
      values,
      rows: [{ projectId: "proj-1", provider: "mock", totalCost: 4.99 }],
    });
    expect(
      await below.service.check({ projectId: "proj-1", provider: "mock" })
    ).toBeUndefined();
    const at = harness({
      values,
      rows: [{ projectId: "proj-1", provider: "mock", totalCost: 5 }],
    });
    expect(
      await at.service.check({ projectId: "proj-1", provider: "mock" })
    ).toEqual({
      cap: "provider",
      name: "mock",
      spent: 5,
      limit: 5,
      unit: "money",
      currency: "USD",
      priceUnknown: false,
      period: "month",
    });
    const companyAt = harness({
      values,
      rows: [{ projectId: "proj-1", provider: "mock", totalCost: 10 }],
    });
    expect(
      await companyAt.service.check({ projectId: "proj-1", provider: "mock" })
    ).toEqual({
      cap: "provider",
      name: "mock",
      spent: 10,
      limit: 10,
      unit: "money",
      currency: "USD",
      priceUnknown: false,
      period: "month",
    });
  });

  it("checks a project cap and counts the row of the lead in the project of its task", async () => {
    const task = taskView({
      id: "t1",
      title: "Lead",
      sessionId: "lead",
      projectId: "proj-1",
    });
    const values = {
      budget: budgetState({
        projects: { "proj-1": layer({ limit: 10 }) },
      }),
    };
    const below = harness({
      values,
      rows: [{ sessionId: "lead", totalCost: 9 }],
    });
    expect(
      await below.service.check({ projectId: "proj-1", task, tasks: [task] })
    ).toBeUndefined();
    const at = harness({
      values,
      rows: [{ sessionId: "lead", totalCost: 10 }],
    });
    expect(
      await at.service.check({ projectId: "proj-1", task, tasks: [task] })
    ).toEqual({
      cap: "project",
      name: "proj-1",
      spent: 10,
      limit: 10,
      unit: "money",
      currency: "USD",
      priceUnknown: false,
      period: "month",
    });
  });

  it("checks the company cap and flags an unknown price", async () => {
    const values = {
      budget: budgetState({
        company: layer({ limit: 100, hardStopThreshold: 1 }),
      }),
    };
    const below = harness({ values, rows: [{ totalCost: 99 }] });
    expect(await below.service.check({})).toBeUndefined();
    const at = harness({
      values,
      rows: [{ totalCost: 100, priceKnown: false }],
    });
    expect(await at.service.check({})).toEqual({
      cap: "company",
      spent: 100,
      limit: 100,
      unit: "money",
      currency: "USD",
      priceUnknown: true,
      period: "month",
    });
  });
});

describe("BudgetService window, daily and currency (unit)", () => {
  const reporter = installReporter("unit-server-budget-window");
  const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime();

  void itReportsOnFailure("a daily limit stops and says today", async () => {
    const report = newReport();
    const unit = harness({
      values: {
        budget: budgetState({
          company: layer({ limit: 100, daily: 1, currency: "USD" }),
        }),
      },
      rows: [{ provider: "mock", totalCost: 1, currency: "USD", createdAt: NOW }],
      now: () => NOW,
    });
    const stop = await unit.service.check({ provider: "mock" });
    report.assertToEqual(
      {
        cap: "company",
        spent: 1,
        limit: 1,
        unit: "money",
        currency: "USD",
        priceUnknown: false,
        period: "day",
      },
      stop,
      "daily cap stops"
    );
    const { budgetText } = await import("../../../src/backend/core/task/budget");
    report.assertToBe(
      "company reached 1 of 1 USD today",
      budgetText(stop!),
      "the text says today"
    );
    await submitReport(reporter, report, { status: 402, data: stop });
  });

  void itReportsOnFailure(
    "counts only the currency of the limit and names the others",
    async () => {
      const report = newReport();
      const unit = harness({
        values: {
          budget: budgetState({
            company: layer({ limit: 10, currency: "USD" }),
          }),
        },
        rows: [
          { totalCost: 5, currency: "USD", createdAt: NOW },
          { totalCost: 5, currency: "EUR", createdAt: NOW },
        ],
        now: () => NOW,
      });
      const view = await unit.service.get();
      report.assertToBe(5, view.spent, "only USD counts");
      report.assertToBe("USD", view.spentCurrency, "currency of the limit");
      report.assertToEqual(
        [{ currency: "EUR", amount: 5 }],
        view.uncounted,
        "other currency named, not added"
      );
      report.assertToBe(0.5, view.usageRatio, "ratio uses the limit currency");
      report.assertToBe("ok", view.state, "state of the limit");
      report.assertToBe("2026-12", view.month, "month of the sums");
      report.assertToBe(5, view.spentToday, "spend of today");
      report.assertToBe(null, view.daily, "no daily limit");
      report.assertToBe("unset", view.dailyState, "daily state unset");
      await submitReport(reporter, report, { status: 200, data: view });
    }
  );

  void itReportsOnFailure(
    "null takes the limit away and nothing is stopped",
    async () => {
      const report = newReport();
      const unit = harness({
        values: {
          budget: budgetState({
            company: layer({ limit: 10, currency: "USD" }),
          }),
        },
        rows: [{ provider: "mock", totalCost: 50, createdAt: NOW }],
        now: () => NOW,
      });
      report.assertToBeDefined(
        await unit.service.check({ provider: "mock" }),
        "capped before"
      );
      const cleared = await unit.service.update({ limit: null, currency: "USD" });
      report.assertToBe(0, cleared.limit, "limit is none");
      report.assertToBe("unset", cleared.state, "state unset");
      const stored = (unit.values.budget as PersistedBudgetState).company!;
      report.assertToBe(0, stored.limit, "stored limit is 0");
      report.assertToBe(
        undefined,
        await unit.service.check({ provider: "mock" }),
        "nothing stopped"
      );
      await submitReport(reporter, report, { status: 200, data: cleared });
    }
  );

  void itReportsOnFailure(
    "says how many calls have no known price",
    async () => {
      const report = newReport();
      const unit = harness({
        values: {
          budget: budgetState({
            company: layer({ limit: 10, currency: "USD" }),
          }),
        },
        rows: [
          { totalCost: 0, priceKnown: false, createdAt: NOW },
          { totalCost: 0, priceKnown: false, createdAt: NOW },
          { totalCost: 1, priceKnown: true, createdAt: NOW },
        ],
        now: () => NOW,
      });
      const view = await unit.service.get();
      report.assertToBe(2, view.callsWithoutPrice, "unknown price counted");
      report.assertToBe(1, view.spent, "known spend kept");
      await submitReport(reporter, report, { status: 200, data: view });
    }
  );
});

describe("BudgetService store rows, thresholds and legacy source (unit)", () => {
  const reporter = installReporter("unit-server-budget-store");
  const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime();

  function fakeRow(overrides: FakeCostRow = {}): any {
    return {
      id: overrides.id ?? "row-1",
      provider: overrides.provider ?? "mock",
      model: "mock-model",
      taskId: overrides.taskId,
      sessionId: overrides.sessionId,
      projectId: overrides.projectId,
      totalCost: overrides.totalCost ?? 0,
      currency: overrides.currency ?? "USD",
      inputTokens: overrides.inputTokens ?? 0,
      outputTokens: overrides.outputTokens ?? 0,
      priceKnown: overrides.priceKnown ?? true,
      createdAt: overrides.createdAt ?? NOW,
    };
  }

  function store(
    rowsRef: () => FakeCostRow[],
    options: { memory?: boolean } = {}
  ): BudgetCostSource {
    const memory = options.memory === true;
    return {
      rows: () => (memory ? rowsRef().map(fakeRow) : []),
      totals: () => ({
        totalCost: memory
          ? rowsRef().reduce((sum, row) => sum + (row.totalCost ?? 0), 0)
          : 0,
        currency: "USD",
        inputTokens: 0,
        outputTokens: 0,
        calls: memory ? rowsRef().length : 0,
      }),
      all: async () => rowsRef().map(fakeRow),
    } as BudgetCostSource;
  }

  function service(
    source: BudgetCostSource,
    values: Record<string, any>
  ): BudgetService {
    return new BudgetService({
      settings: {
        get: async () => ({ id: "global", values, updatedAt: new Date() }),
        update: async () => ({ id: "global", values, updatedAt: new Date() }),
      },
      cost: () => source,
      now: () => NOW,
    });
  }

  void itReportsOnFailure(
    "a layer with no limit reads spend from all(), not process memory",
    async () => {
      const report = newReport();
      const source = store(() => [{ id: "stored", totalCost: 5, currency: "USD" }]);
      const unit = service(source, {
        budget: budgetState({ company: layer({ limit: 0, currency: "USD" }) }),
      });
      const view = await unit.get();
      report.assertToBe(5, view.spent, "spent comes from all()");
      report.assertToBe("USD", view.spentCurrency, "currency from the first row");
      report.assertToBe(5, view.spentToday, "spentToday from all()");
      report.assertToEqual(
        [
          {
            provider: "mock",
            cap: null,
            spent: 5,
            currency: "USD",
            usageRatio: null,
            state: "unset",
          },
        ],
        view.providerUsage,
        "providerUsage from all()"
      );
      await submitReport(reporter, report, { status: 200, data: view });
    }
  );

  void itReportsOnFailure(
    "a layer with only a provider cap reads spend from all()",
    async () => {
      const report = newReport();
      const rows = [{ id: "stored", provider: "mock", totalCost: 5, currency: "USD" }];
      const unit = service(store(() => rows), {
        budget: budgetState({
          company: layer({ limit: 0, currency: "USD", providerCaps: { mock: 5 } }),
        }),
      });
      const view = await unit.get();
      report.assertToBe(5, view.spent, "spent comes from all()");
      report.assertToBe(
        "USD",
        view.providerUsage[0].currency,
        "provider currency is the layer currency"
      );
      report.assertToBe("hard-stop", view.providerUsage[0].state, "provider at cap");
      const stop = await unit.check({ provider: "mock" });
      report.assertToBe("provider", stop?.cap, "check stops the provider cap");
      report.assertToBe("month", stop?.period, "period of the stop");
      await submitReport(reporter, report, {
        status: 200,
        data: { view, stop },
      });
    }
  );

  void itReportsOnFailure(
    "a month limit stops at its limit and daily uses hardStopThreshold",
    async () => {
      const report = newReport();
      let rows: FakeCostRow[] = [{ id: "a", totalCost: 95, currency: "USD" }];
      const unit = service(store(() => rows), {
        budget: budgetState({
          company: layer({
            limit: 100,
            warningThreshold: 0.5,
            hardStopThreshold: 0.9,
          }),
        }),
      });
      report.assertToBe(undefined, await unit.check({}), "95 is below the limit");
      report.assertToBe("warning", (await unit.get()).state, "95 is warning");
      rows = [{ id: "b", totalCost: 100, currency: "USD" }];
      report.assertToBe("hard-stop", (await unit.get()).state, "100 is hard-stop");
      report.assertToEqual(
        {
          cap: "company",
          spent: 100,
          limit: 100,
          unit: "money",
          currency: "USD",
          priceUnknown: false,
          period: "month",
        },
        await unit.check({}),
        "100 reaches the month limit"
      );
      const dailyLayer = layer({
        limit: 0,
        daily: 10,
        warningThreshold: 0.2,
        hardStopThreshold: 0.5,
      });
      const dailyAt = service(
        store(() => [{ id: "d", totalCost: 5, currency: "USD" }]),
        { budget: budgetState({ company: dailyLayer }) }
      );
      report.assertToEqual(
        {
          cap: "company",
          spent: 5,
          limit: 10,
          unit: "money",
          currency: "USD",
          priceUnknown: false,
          period: "day",
        },
        await dailyAt.check({}),
        "today at half the daily limit stops with hardStopThreshold 0.5"
      );
      const dailyBelow = service(
        store(() => [{ id: "e", totalCost: 4, currency: "USD" }]),
        { budget: budgetState({ company: dailyLayer }) }
      );
      report.assertToBe(
        undefined,
        await dailyBelow.check({}),
        "today below the daily hardStopThreshold does not stop"
      );
      await submitReport(reporter, report, {
        status: 200,
        data: { state: (await unit.get()).state },
      });
    }
  );

  void itReportsOnFailure(
    "a source without all does not report a daily state from undated rows",
    async () => {
      const report = newReport();
      const legacy = {
        rows: () => [fakeRow({ totalCost: 50 })],
        totals: () => ({
          totalCost: 50,
          currency: "USD",
          inputTokens: 0,
          outputTokens: 0,
          calls: 1,
        }),
      } as BudgetCostSource;
      const unit = service(legacy, {
        budget: budgetState({
          company: layer({ limit: 0, daily: 1, currency: "USD" }),
        }),
      });
      const view = await unit.get();
      report.assertToBe(0, view.spentToday, "no date, no spend today");
      report.assertToBe("unset", view.dailyState, "no daily state");
      report.assertToBe(undefined, await unit.check({}), "daily stops nothing");
      await submitReport(reporter, report, { status: 200, data: view });
    }
  );

  void itReportsOnFailure(
    "lists only providers of the present month in providerUsage",
    async () => {
      const report = newReport();
      const previous = new Date(2026, 10, 15, 12, 0, 0).getTime();
      const rows: FakeCostRow[] = [
        { id: "old", provider: "old-provider", totalCost: 9, currency: "USD", createdAt: previous },
        { id: "now", provider: "mock", totalCost: 1, currency: "USD", createdAt: NOW },
      ];
      const unit = service(store(() => rows), {
        budget: budgetState({ company: layer({ limit: 100, currency: "USD" }) }),
      });
      const view = await unit.get();
      report.assertToEqual(
        ["mock"],
        view.providerUsage.map((entry) => entry.provider),
        "only this month's providers"
      );
      await submitReport(reporter, report, { status: 200, data: view });
    }
  );
});
