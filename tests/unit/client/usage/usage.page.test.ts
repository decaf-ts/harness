/**
 * @jest-environment ./tests/unit/client/usage/jsdom-web-streams.environment.cjs
 */
import "@angular/compiler";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ɵresolveComponentResources as resolveComponentResources } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  BrowserDynamicTestingModule,
  platformBrowserDynamicTesting,
} from "@angular/platform-browser-dynamic/testing";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { HarnessCostAttributionPage, HarnessUiApi } from "@decaf-ts/for-angular/harness-ui";
import { of, throwError } from "rxjs";
import type {
  HarnessBudgetUpdate,
  HarnessBudgetView,
} from "../../../../src/client/app/services/harness-api.client";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import { UsagePage } from "../../../../src/client/app/pages/usage/usage.page";

const HARNESS_ROOT = resolve(__dirname, "../../../..");
const COMPONENT_DIR = resolve(
  __dirname,
  "../../../../src/client/app/pages/usage",
);

/**
 * Host coverage for the `/usage` route (SAA-3910, UI-124).
 *
 * Covers the real host logic (GET /ai/cost rows, GET/PUT /ai/budget, meter and
 * provider-limit mapping, save/reload/error state, fallback navigation), the
 * real rendered cost surface (which is AOT-compiled), and pins the host→editor
 * template wiring. The budget editor's own rendered behaviour is covered by
 * `harness-budget-editor.component.test.ts`; signal inputs of a JIT-compiled
 * editor cannot be exercised through a parent TestBed template under ts-jest
 * (same limitation as `skills-bar-toggle-render`), so its inputs are driven
 * directly in that suite.
 */

function read(relative: string): string {
  return readFileSync(resolve(HARNESS_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

function budgetView(
  overrides: Partial<HarnessBudgetView> = {},
): HarnessBudgetView {
  return {
    scope: "company",
    projectId: null,
    limit: 200,
    currency: "USD",
    warningThreshold: 0.8,
    hardStopThreshold: 1,
    providerCaps: { openai: 50, anthropic: 0 },
    spent: 40,
    spentCurrency: "USD",
    warningAt: 160,
    hardStopAt: 200,
    usageRatio: 0.2,
    state: "ok",
    providerUsage: [
      {
        provider: "openai",
        cap: 50,
        spent: 20,
        currency: "USD",
        usageRatio: 0.4,
        state: "ok",
      },
      {
        provider: "anthropic",
        cap: 0,
        spent: 10,
        currency: "USD",
        usageRatio: null,
        state: "unset",
      },
      {
        provider: "vertex",
        cap: null,
        spent: 10,
        currency: "USD",
        usageRatio: null,
        state: "unset",
      },
    ],
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function costRows() {
  return [
    {
      provider: "openai",
      model: "gpt-4.1",
      projectId: "alpha",
      calls: 3,
      inputTokens: 100,
      outputTokens: 50,
      totalCost: 20,
      currency: "USD",
    },
    {
      provider: "anthropic",
      model: "claude",
      projectId: "alpha",
      calls: 1,
      inputTokens: 30,
      outputTokens: 10,
      totalCost: 10,
      currency: "USD",
    },
  ];
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush(turns = 10): Promise<void> {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve();
  }
}

interface HostStubs {
  aiCostRows: jest.Mock;
  aiBudget: jest.Mock;
  updateAiBudget: jest.Mock;
  navigate: jest.Mock;
}

function stubs(options: {
  rows?: () => unknown;
  budget?: () => Promise<HarnessBudgetView>;
  update?: (update: HarnessBudgetUpdate) => Promise<HarnessBudgetView>;
} = {}): HostStubs {
  return {
    aiCostRows: jest.fn(options.rows ?? (() => of(costRows()))),
    aiBudget: jest.fn(options.budget ?? (() => Promise.resolve(budgetView()))),
    updateAiBudget: jest.fn(
      options.update ?? (() => Promise.resolve(budgetView())),
    ),
    navigate: jest.fn(() => Promise.resolve(true)),
  };
}

function configure(stubsValue: HostStubs): void {
  TestBed.configureTestingModule({
    imports: [UsagePage],
    providers: [
      { provide: HarnessUiApi, useValue: { aiCostRows: stubsValue.aiCostRows } },
      {
        provide: HarnessApiClient,
        useValue: {
          aiBudget: stubsValue.aiBudget,
          updateAiBudget: stubsValue.updateAiBudget,
        },
      },
      { provide: Router, useValue: { navigate: stubsValue.navigate } },
      {
        provide: TranslateService,
        useValue: {
          instant: (key: string, params?: Record<string, unknown>) =>
            params ? `${key}|${JSON.stringify(params)}` : key,
        },
      },
    ],
  });
}

function page(stubsValue: HostStubs): UsagePage {
  configure(stubsValue);
  return TestBed.runInInjectionContext(() => new UsagePage());
}

function query<T extends Element = HTMLElement>(
  fixture: { nativeElement: HTMLElement },
  testId: string,
): T | null {
  return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T | null;
}

beforeAll(async () => {
  TestBed.initTestEnvironment(
    BrowserDynamicTestingModule,
    platformBrowserDynamicTesting(),
  );
  await resolveComponentResources((url) =>
    Promise.resolve(
      readFileSync(resolve(COMPONENT_DIR, url.split("/").pop() ?? ""), "utf8"),
    ),
  );
});

afterEach(() => {
  TestBed.resetTestingModule();
});

describe("UsagePage load", () => {
  it("reads cost rows and the persisted budget, feeding the meter and provider limits", async () => {
    const host = stubs();
    const instance = page(host);

    instance.ngOnInit();
    await flush();

    expect(host.aiCostRows).toHaveBeenCalledTimes(1);
    expect(host.aiBudget).toHaveBeenCalledTimes(1);
    expect(instance.rows()).toHaveLength(2);
    expect(instance.error()).toBeNull();
    expect(instance.budget()?.limit).toBe(200);
    expect(instance.budgetLoading()).toBe(false);
    expect(instance.meterBudget()).toEqual({
      currency: "USD",
      limit: 200,
      spent: 40,
    });
    // Only providers with a positive cap become provider limits.
    expect(instance.providerLimits()).toEqual([
      { id: "openai", label: "openai", used: 20, limit: 50, unit: "USD" },
    ]);
  });

  it("records a cost-row load failure without hiding the budget", async () => {
    const host = stubs({
      rows: () => throwError(() => new Error("cost rows down")),
    });
    const instance = page(host);

    instance.ngOnInit();
    await flush();

    expect(instance.error()).toBe("cost rows down");
    expect(instance.rows()).toHaveLength(0);
    expect(instance.budget()?.limit).toBe(200);
  });
});

describe("UsagePage load error", () => {
  it("surfaces a GET /ai/budget failure and retries into a populated view", async () => {
    const host = stubs();
    host.aiBudget
      .mockRejectedValueOnce(new Error("budget service down"))
      .mockResolvedValueOnce(budgetView());
    const instance = page(host);

    instance.ngOnInit();
    await flush();

    expect(instance.budgetError()).toBe("budget service down");
    expect(instance.budget()).toBeNull();
    expect(instance.budgetLoading()).toBe(false);

    instance.loadBudget();
    await flush();

    expect(host.aiBudget).toHaveBeenCalledTimes(2);
    expect(instance.budgetError()).toBeNull();
    expect(instance.budget()?.limit).toBe(200);
  });
});

describe("UsagePage save", () => {
  const update: HarnessBudgetUpdate = {
    scope: "company",
    limit: 300,
    currency: "EUR",
    warningThreshold: 0.7,
    hardStopThreshold: 0.9,
    providerCaps: { openai: 120 },
  };
  const recomputed = budgetView({
    limit: 300,
    currency: "EUR",
    warningThreshold: 0.7,
    hardStopThreshold: 0.9,
    providerCaps: { openai: 120 },
    spent: 55,
    warningAt: 210,
    hardStopAt: 270,
    usageRatio: 55 / 300,
    providerUsage: [
      {
        provider: "openai",
        cap: 120,
        spent: 20,
        currency: "USD",
        usageRatio: 20 / 120,
        state: "ok",
      },
    ],
  });

  it("PUTs once, exposes the in-flight saving state, then adopts the recomputed view", async () => {
    const pending = deferred<HarnessBudgetView>();
    const host = stubs({ update: () => pending.promise });
    const instance = page(host);
    instance.ngOnInit();
    await flush();

    instance.saveBudget(update);
    await flush(2);

    expect(host.updateAiBudget).toHaveBeenCalledTimes(1);
    expect(host.updateAiBudget).toHaveBeenCalledWith(update);
    expect(instance.saving()).toBe(true);
    expect(instance.saveError()).toBeNull();

    // A second submit while in flight is ignored.
    instance.saveBudget(update);
    expect(host.updateAiBudget).toHaveBeenCalledTimes(1);

    pending.resolve(recomputed);
    await flush();

    expect(instance.saving()).toBe(false);
    expect(instance.saveState()).toBe("saved");
    expect(instance.saveError()).toBeNull();
    expect(instance.budget()).toEqual(recomputed);
    expect(instance.meterBudget()).toEqual({
      currency: "EUR",
      limit: 300,
      spent: 55,
    });
    expect(instance.providerLimits()).toEqual([
      { id: "openai", label: "openai", used: 20, limit: 120, unit: "USD" },
    ]);
  });

  it("keeps the persisted budget and reports a PUT failure without a false success", async () => {
    const host = stubs({
      update: () => Promise.reject(new Error("limit rejected")),
    });
    const instance = page(host);
    instance.ngOnInit();
    await flush();

    instance.saveBudget(update);
    await flush();

    expect(instance.saving()).toBe(false);
    expect(instance.saveState()).toBe("idle");
    expect(instance.saveError()).toBe("limit rejected");
    expect(instance.budget()?.limit).toBe(200);
    expect(instance.meterBudget()).toEqual({
      currency: "USD",
      limit: 200,
      spent: 40,
    });
  });
});

describe("UsagePage fallback", () => {
  it("delegates fallback editing to the /routing editor", () => {
    const host = stubs();
    const instance = page(host);

    instance.openFallback();

    expect(host.navigate).toHaveBeenCalledWith(["/routing"]);
  });
});

describe("UsagePage rendered cost surface", () => {
  it("renders the supplied rows, budget meter, and capped provider limits", async () => {
    TestBed.configureTestingModule({
      imports: [HarnessCostAttributionPage],
      providers: [
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string, params?: Record<string, unknown>) =>
              params ? `${key}|${JSON.stringify(params)}` : key,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(HarnessCostAttributionPage);
    fixture.componentRef.setInput("rows", costRows());
    fixture.componentRef.setInput("budget", {
      currency: "USD",
      limit: 200,
      spent: 40,
    });
    fixture.componentRef.setInput("providerLimits", [
      { id: "openai", label: "openai", used: 20, limit: 50, unit: "USD" },
    ]);
    fixture.detectChanges();
    await flush(2);
    fixture.detectChanges();

    expect(query(fixture, "usage-cost-calls")?.textContent).toContain("2");
    expect(query(fixture, "usage-cost-budget")?.textContent).toMatch(/40/);
    expect(query(fixture, "usage-cost-budget")?.textContent).toMatch(/200/);
    expect(query(fixture, "usage-cost-provider-limits")).not.toBeNull();
    expect(query(fixture, "usage-cost-limit-openai")).not.toBeNull();
  });
});

describe("UsagePage template wiring", () => {
  const source = read("src/client/app/pages/usage/usage.page.ts");

  it("feeds the cost surface from the loaded rows/budget and provider limits", () => {
    expect(source).toContain('data-testid="usage-cost-page-host"');
    expect(source).toContain('[rows]="rows()"');
    expect(source).toContain('[error]="error()"');
    expect(source).toContain('[budget]="meterBudget()"');
    expect(source).toContain('[providerLimits]="providerLimits()"');
  });

  it("feeds the editor draft and save/error/saving state from the host signals", () => {
    expect(source).toContain('data-testid="usage-budget-host"');
    expect(source).toContain('[budget]="budget()"');
    expect(source).toContain('[loading]="budgetLoading()"');
    expect(source).toContain('[saving]="saving()"');
    expect(source).toContain('[error]="budgetError()"');
    expect(source).toContain('[saveError]="saveError()"');
    expect(source).toContain('[saved]="saveState() === \'saved\'"');
    expect(source).toContain('(save)="saveBudget($event)"');
    expect(source).toContain('(reload)="loadBudget()"');
    expect(source).toContain('(fallback)="openFallback()"');
  });

  it("delegates fallback to /routing instead of embedding a second editor", () => {
    expect(source).toContain('this.router.navigate(["/routing"])');
    expect(source).not.toContain("routing-editor");
    expect(source).not.toContain("routing-save");
  });
});
