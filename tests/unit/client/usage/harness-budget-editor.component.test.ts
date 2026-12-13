/**
 * @jest-environment ./tests/unit/client/core/script-realm/jsdom.environment.cjs
 */
import "@angular/compiler";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ɵresolveComponentResources as resolveComponentResources, ɵSIGNAL } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  BrowserDynamicTestingModule,
  platformBrowserDynamicTesting,
} from "@angular/platform-browser-dynamic/testing";
import { TranslateService } from "@ngx-translate/core";
import type { HarnessBudgetUpdate, HarnessBudgetView } from "../../../../src/client/app/services/harness-api.client";
import { HarnessBudgetEditorComponent } from "../../../../src/client/app/pages/usage/harness-budget-editor.component";

const COMPONENT_DIR = resolve(
  __dirname,
  "../../../../src/client/app/pages/usage",
);

/**
 * Rendered component coverage for the UI-124 budget/cap editor (SAA-3910).
 *
 * The editor lives in a standalone Angular template, so the plain ts-jest
 * contract pattern cannot prove the form actually validates, emits the update
 * shape, or reacts to saving/error inputs. This suite mounts the real
 * component with its real template and drives it through the DOM.
 */

function applySignalInput(instance: object, name: string, value: unknown): void {
  const signal = (instance as Record<string, unknown>)[name] as Record<symbol, unknown>;
  const node = signal[ɵSIGNAL] as {
    applyValueToInputSignal(target: unknown, next: unknown): void;
  };
  node.applyValueToInputSignal(node, value);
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

interface EditorInputs {
  budget?: HarnessBudgetView | null;
  loading?: boolean;
  saving?: boolean;
  error?: string | null;
  saveError?: string | null;
  saved?: boolean;
}

async function createEditor(inputs: EditorInputs = {}) {
  TestBed.configureTestingModule({
    imports: [HarnessBudgetEditorComponent],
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
  const fixture = TestBed.createComponent(HarnessBudgetEditorComponent);
  applySignalInput(fixture.componentInstance, "budget", inputs.budget ?? budgetView());
  applySignalInput(fixture.componentInstance, "loading", inputs.loading ?? false);
  applySignalInput(fixture.componentInstance, "saving", inputs.saving ?? false);
  applySignalInput(fixture.componentInstance, "error", inputs.error ?? null);
  applySignalInput(fixture.componentInstance, "saveError", inputs.saveError ?? null);
  applySignalInput(fixture.componentInstance, "saved", inputs.saved ?? false);
  await Promise.resolve();
  TestBed.tick();
  fixture.detectChanges();
  await Promise.resolve();
  fixture.detectChanges();
  return fixture;
}

function query<T extends Element = HTMLElement>(
  fixture: { nativeElement: HTMLElement },
  testId: string,
): T | null {
  return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T | null;
}

function inputValue(
  fixture: { nativeElement: HTMLElement },
  testId: string,
): string {
  return (query<HTMLInputElement>(fixture, testId) as HTMLInputElement).value;
}

function type(
  fixture: { nativeElement: HTMLElement; detectChanges(): void },
  testId: string,
  value: string,
): void {
  const input = query<HTMLInputElement>(fixture, testId);
  if (!input) throw new Error(`input ${testId} not found`);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  fixture.detectChanges();
}

async function flush(fixture: { detectChanges(): void }): Promise<void> {
  await Promise.resolve();
  fixture.detectChanges();
  await Promise.resolve();
  fixture.detectChanges();
}

function submit(fixture: { nativeElement: HTMLElement; detectChanges(): void }): void {
  const form = fixture.nativeElement.querySelector("form") as HTMLFormElement;
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  fixture.detectChanges();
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

describe("HarnessBudgetEditorComponent load and threshold display", () => {
  it("populates the draft and provider caps from the server budget view", async () => {
    const fixture = await createEditor();

        expect(query(fixture, "usage-budget-editor")).not.toBeNull();
    expect(inputValue(fixture, "usage-budget-limit")).toBe("200");
    expect(inputValue(fixture, "usage-budget-currency")).toBe("USD");
    expect(inputValue(fixture, "usage-budget-warning")).toBe("80");
    expect(inputValue(fixture, "usage-budget-hardstop")).toBe("100");
    expect(inputValue(fixture, "usage-budget-cap-input-openai")).toBe("50");
    expect(inputValue(fixture, "usage-budget-cap-input-anthropic")).toBe("0");
    expect(query(fixture, "usage-budget-cap-vertex")).not.toBeNull();
  });

  it("renders warning/hard-stop percentages with their derived amounts", async () => {
    const fixture = await createEditor();
    const thresholds = query(fixture, "usage-budget-thresholds");

    expect(thresholds).not.toBeNull();
    expect(thresholds?.textContent).toContain("harness.ai.budget.warningAt");
    expect(thresholds?.textContent).toContain('"percent":"80"');
    expect(thresholds?.textContent).toContain('"percent":"100"');
    // limit 200 x 80% / 100% -> formatted money amounts
    expect(thresholds?.textContent).toMatch(/160/);
    expect(thresholds?.textContent).toMatch(/200/);
  });

  it("reflects the server state in the badge tone", async () => {
    const warning = await createEditor({ budget: budgetView({ state: "warning" }) });
    const warnBadge = query(warning, "usage-budget-state") as HTMLElement;
    expect(warnBadge.textContent).toContain("harness.ai.budget.state.warning");
    expect(warnBadge.classList.contains("be-state--warn")).toBe(true);

    TestBed.resetTestingModule();
    const hardStop = await createEditor({ budget: budgetView({ state: "hard-stop" }) });
    const failBadge = query(hardStop, "usage-budget-state") as HTMLElement;
    expect(failBadge.textContent).toContain("harness.ai.budget.state.hard-stop");
    expect(failBadge.classList.contains("be-state--fail")).toBe(true);
  });
});

describe("HarnessBudgetEditorComponent edit and save", () => {
  it("emits the normalized update payload from the edited draft", async () => {
    const fixture = await createEditor();
    const emitted: HarnessBudgetUpdate[] = [];
    fixture.componentInstance.save.subscribe((update) => emitted.push(update));

    type(fixture, "usage-budget-limit", "450.5");
    type(fixture, "usage-budget-currency", "eur");
    type(fixture, "usage-budget-warning", "75");
    type(fixture, "usage-budget-hardstop", "95");
    type(fixture, "usage-budget-cap-input-openai", "120");
    submit(fixture);

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual({
      scope: "company",
      limit: 450.5,
      currency: "EUR",
      warningThreshold: 0.75,
      hardStopThreshold: 0.95,
      providerCaps: { openai: 120, anthropic: 0 },
    });
  });

  it("keeps the project scope and projectId when saving a project budget", async () => {
    const fixture = await createEditor({
      budget: budgetView({ scope: "project", projectId: "proj-7" }),
    });
    const emitted: HarnessBudgetUpdate[] = [];
    fixture.componentInstance.save.subscribe((update) => emitted.push(update));

    submit(fixture);

    expect(emitted[0].scope).toBe("project");
    expect(emitted[0].projectId).toBe("proj-7");
  });

  it("adds and removes per-provider caps", async () => {
    const fixture = await createEditor();

    type(fixture, "usage-budget-new-provider", "mistral");
    type(fixture, "usage-budget-new-cap", "25");
    (query(fixture, "usage-budget-add-provider") as HTMLButtonElement).click();
    await flush(fixture);

    expect(inputValue(fixture, "usage-budget-cap-input-mistral")).toBe("25");

    (query(fixture, "usage-budget-cap-remove-mistral") as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(query(fixture, "usage-budget-cap-mistral")).toBeNull();
  });

  it("restores the draft from the budget view on reset", async () => {
    const fixture = await createEditor();

    type(fixture, "usage-budget-limit", "999");
    expect(inputValue(fixture, "usage-budget-limit")).toBe("999");

    (query(fixture, "usage-budget-reset") as HTMLButtonElement).click();
    await flush(fixture);

    expect(inputValue(fixture, "usage-budget-limit")).toBe("200");
  });
});

describe("HarnessBudgetEditorComponent validation", () => {
  const cases: Array<{ name: string; mutate: (fixture: ReturnType<typeof createEditor>) => void; key: string }> = [
    {
      name: "non-positive limit",
      mutate: (fixture) => type(fixture, "usage-budget-limit", "0"),
      key: "harness.ai.budget.validation.limit",
    },
    {
      name: "currency that is not three letters",
      mutate: (fixture) => type(fixture, "usage-budget-currency", "US"),
      key: "harness.ai.budget.validation.currency",
    },
    {
      name: "warning above the hard stop",
      mutate: (fixture) => type(fixture, "usage-budget-warning", "120"),
      key: "harness.ai.budget.validation.order",
    },
    {
      name: "negative provider cap",
      mutate: (fixture) => type(fixture, "usage-budget-cap-input-openai", "-5"),
      key: "harness.ai.budget.validation.cap",
    },
  ];

  for (const testCase of cases) {
    it(`blocks save with an inline message for ${testCase.name}`, async () => {
      const fixture = await createEditor();
      const emitted: HarnessBudgetUpdate[] = [];
      fixture.componentInstance.save.subscribe((update) => emitted.push(update));

      testCase.mutate(fixture);
      fixture.detectChanges();

      const validation = query(fixture, "usage-budget-validation");
      expect(validation).not.toBeNull();
      expect(validation?.textContent).toContain(testCase.key);
      expect((query(fixture, "usage-budget-save") as HTMLButtonElement).disabled).toBe(true);

      submit(fixture);
      expect(emitted).toHaveLength(0);
    });
  }
});

describe("HarnessBudgetEditorComponent saving state", () => {
  it("disables the form and swaps the save label while a save is in flight", async () => {
    const fixture = await createEditor({ saving: true });

    const save = query(fixture, "usage-budget-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(save.textContent).toContain("harness.ai.budget.saving");
  });
});

describe("HarnessBudgetEditorComponent load error", () => {
  it("replaces the form with the load error and reloads on retry", async () => {
    const fixture = await createEditor({ error: "budget unavailable" });
    let reloads = 0;
    fixture.componentInstance.reload.subscribe(() => (reloads += 1));

    expect(query(fixture, "usage-budget-error")?.textContent).toContain("budget unavailable");
    expect(fixture.nativeElement.querySelector("form")).toBeNull();

    (query(fixture, "usage-budget-retry") as HTMLButtonElement).click();
    expect(reloads).toBe(1);
  });

  it("shows the loading status while the budget request is pending", async () => {
    const fixture = await createEditor({ loading: true });

    expect(query(fixture, "usage-budget-loading")).not.toBeNull();
    expect(fixture.nativeElement.querySelector("form")).toBeNull();
  });
});

describe("HarnessBudgetEditorComponent save error and saved confirmation", () => {
  it("keeps the form and shows a save error without a false success", async () => {
    const fixture = await createEditor({ saveError: "PUT /ai/budget failed" });

    expect(query(fixture, "usage-budget-save-error")?.textContent).toContain(
      "PUT /ai/budget failed",
    );
    expect(fixture.nativeElement.querySelector("form")).not.toBeNull();
    expect(query(fixture, "usage-budget-saved")?.textContent?.trim()).toBe("");
  });

  it("shows the saved confirmation until the draft is edited again", async () => {
    const fixture = await createEditor({ saved: true });

    expect(query(fixture, "usage-budget-saved")?.textContent).toContain(
      "harness.ai.budget.saved",
    );

    type(fixture, "usage-budget-limit", "201");

    expect(query(fixture, "usage-budget-saved")?.textContent?.trim()).toBe("");
  });
});

describe("HarnessBudgetEditorComponent fallback handoff", () => {
  it("emits fallback for the routing editor and has no embedded fallback editor", async () => {
    const fixture = await createEditor();
    let fallbacks = 0;
    fixture.componentInstance.fallback.subscribe(() => (fallbacks += 1));

    const link = query(fixture, "usage-fallback-link") as HTMLButtonElement;
    expect(link).not.toBeNull();
    expect(query(fixture, "usage-budget-fallback")).not.toBeNull();
    // The routing editor (UI-119) owns fallback editing; this page must not
    // duplicate it.
    expect(query(fixture, "routing-editor")).toBeNull();

    link.click();
    expect(fallbacks).toBe(1);
  });
});
