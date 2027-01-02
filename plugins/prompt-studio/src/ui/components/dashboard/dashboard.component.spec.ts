/**
 * @module harness-prompt-studio/ui/components/dashboard/spec
 * @summary Project dashboard: empty project view, totals, two count charts with legends, daily
 * tokens and spend charts per currency, unpriced note and the New Prompt action.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  DcfApexBarChartComponent,
  DcfApexLineChartComponent,
} from "@decaf-ts/for-angular/charts";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { formatPromptStudioMoney, promptStudioDate } from "../../helpers/format";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  fakePromptStudioTransport,
  promptStudioDashboardView,
  type FakePromptStudioTransport,
} from "../../testing/fake-transport";
import { DcfHarnessPromptStudioDashboardComponent } from "./dashboard.component";
import type { PromptStudioDashboardView } from "../../../shared/contracts";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

const flat = (node: Element | null | undefined): string =>
  (node?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("Prompt Studio dashboard", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioDashboardComponent>;
  let transport: FakePromptStudioTransport;

  const mount = async (
    view: PromptStudioDashboardView,
    inputs: Record<string, unknown> = {}
  ): Promise<void> => {
    transport = fakePromptStudioTransport({ dashboard: view });
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioDashboardComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioDashboardComponent);
    fixture.componentRef.setInput("projectId", "default");
    fixture.componentRef.setInput("hasPrompts", true);
    for (const [key, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(key, value);
    }
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport["dashboard"]).toHaveBeenCalledWith("default");
      expect(
        (fixture.nativeElement as HTMLElement).querySelector(
          '[data-testid="prompt-studio-dashboard-empty"], [data-testid="prompt-studio-dashboard-totals"]'
        )
      ).not.toBeNull();
    }, 4000);
    fixture.detectChanges();
  };

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null =>
    host().querySelector(`[data-testid="${id}"]`);
  const lines = () =>
    fixture.debugElement
      .queryAll(By.directive(DcfApexLineChartComponent))
      .map((node) => node.componentInstance as DcfApexLineChartComponent);
  const bars = () =>
    fixture.debugElement
      .queryAll(By.directive(DcfApexBarChartComponent))
      .map((node) => node.componentInstance as DcfApexBarChartComponent);

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  it("[C10] shows New Prompt and Import Project instead when the project has no prompt", async () => {
    await mount(promptStudioDashboardView(), { hasPrompts: false });
    const empty = byTestId("prompt-studio-dashboard-empty");
    expect(empty).not.toBeNull();
    expect(byTestId("prompt-studio-dashboard-totals")).toBeNull();
    expect(empty!.querySelector('[data-testid="prompt-studio-dashboard-new-prompt"]')).not.toBeNull();
    expect(empty!.querySelector('[data-testid="prompt-studio-dashboard-import"]')).not.toBeNull();
    expect(flat(empty!.querySelector('[data-testid="prompt-studio-dashboard-new-prompt"]'))).toContain(
      "New Prompt"
    );
    expect(flat(empty!.querySelector('[data-testid="prompt-studio-dashboard-import"]'))).toContain(
      "Import Project"
    );
    const created = vi.fn();
    fixture.componentInstance.newPromptEvent.subscribe(created);
    (empty!.querySelector('[data-testid="prompt-studio-dashboard-new-prompt"] button') as HTMLButtonElement).click();
    expect(created).toHaveBeenCalledTimes(1);
  });

  it("[C11] shows completions by model and by provider as two charts, each with a legend holding its counts", async () => {
    await mount(
      promptStudioDashboardView({
        models: [
          { model: "gpt-4o", count: 3 },
          { model: "claude", count: 1 },
        ],
        providers: [
          { provider: "openai", count: 3 },
          { provider: "anthropic", count: 1 },
        ],
      })
    );
    const barCharts = bars();
    expect(barCharts).toHaveLength(2);
    expect(barCharts[0].data()).toEqual([
      { label: "gpt-4o", count: 3 },
      { label: "claude", count: 1 },
    ]);
    expect(barCharts[1].data()).toEqual([
      { label: "openai", count: 3 },
      { label: "anthropic", count: 1 },
    ]);
    const modelRows = [...host().querySelectorAll('[data-testid="prompt-studio-dashboard-model-row"]')];
    expect(modelRows.map(flat)).toEqual(["gpt-4o: 3", "claude: 1"]);
    const providerRows = [...host().querySelectorAll('[data-testid="prompt-studio-dashboard-provider-row"]')];
    expect(providerRows.map(flat)).toEqual(["openai: 3", "anthropic: 1"]);
  });

  it("[C12] shows input and output tokens per local day and spend per local day for the last 30 days", async () => {
    const base = promptStudioDashboardView();
    const days = base.days.map((day, index) => ({
      ...day,
      inputTokens: index === 29 ? 100 : 0,
      outputTokens: index === 29 ? 20 : 0,
      spend: index === 29 ? [{ currency: "USD", cost: 0.75 }] : [],
    }));
    await mount(
      promptStudioDashboardView({
        days,
        spendSeries: [
          {
            currency: "USD",
            points: days.map((day, index) => ({ day: day.day, cost: index === 29 ? 0.75 : 0 })),
          },
        ],
      })
    );
    const lineCharts = lines();
    expect(lineCharts).toHaveLength(2);
    const tokenData = lineCharts[0].data() as Array<Record<string, unknown>>;
    expect(tokenData).toHaveLength(60);
    expect(tokenData[58]).toEqual({
      label: days[29].day,
      series: "Input tokens",
      tokens: 100,
    });
    expect(tokenData[59]).toEqual({
      label: days[29].day,
      series: "Output tokens",
      tokens: 20,
    });
    expect(flat(byTestId("prompt-studio-dashboard-tokens-input"))).toBe("Input tokens");
    expect(flat(byTestId("prompt-studio-dashboard-tokens-output"))).toBe("Output tokens");
    const spendData = lineCharts[1].data() as Array<Record<string, unknown>>;
    expect(spendData).toHaveLength(30);
    expect(spendData[29]).toEqual({ label: days[29].day, cost: 0.75 });
    expect(flat(byTestId("prompt-studio-dashboard-spend-currency-USD"))).toBe("USD");
  });

  it("[C13] shows total spend, total input and output tokens, the latest completion and New Prompt", async () => {
    const latest = 1_700_000_500_000;
    await mount(
      promptStudioDashboardView({
        totals: {
          inputTokens: 1200,
          outputTokens: 340,
          spend: [{ currency: "USD", cost: 1.25 }],
          completions: 7,
        },
        latest,
      })
    );
    expect(flat(byTestId("prompt-studio-dashboard-total-completions"))).toBe("7");
    expect(flat(byTestId("prompt-studio-dashboard-total-input-tokens"))).toBe("1,200");
    expect(flat(byTestId("prompt-studio-dashboard-total-output-tokens"))).toBe("340");
    expect(flat(byTestId("prompt-studio-dashboard-total-spend"))).toContain(
      formatPromptStudioMoney(1.25, "USD", "en")
    );
    expect(flat(byTestId("prompt-studio-dashboard-latest"))).toBe(
      promptStudioDate(latest, "en")
    );
    const newPrompt = byTestId("prompt-studio-dashboard-new-prompt");
    expect(newPrompt).not.toBeNull();
    expect(flat(newPrompt)).toContain("New Prompt");
    const emitted = vi.fn();
    fixture.componentInstance.newPromptEvent.subscribe(emitted);
    (newPrompt!.querySelector("button") as HTMLButtonElement).click();
    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it("[C14] shows one amount and one series per currency and adds none together", async () => {
    const base = promptStudioDashboardView();
    const days = base.days.map((day, index) => ({
      ...day,
      spend:
        index === 29
          ? [
              { currency: "EUR", cost: 2 },
              { currency: "USD", cost: 1.5 },
            ]
          : [],
    }));
    const latestPoint = (currency: string, cost: number) => ({
      currency,
      points: days.map((day, index) => ({ day: day.day, cost: index === 29 ? cost : 0 })),
    });
    await mount(
      promptStudioDashboardView({
        totals: {
          inputTokens: 0,
          outputTokens: 0,
          spend: [
            { currency: "EUR", cost: 2 },
            { currency: "USD", cost: 1.5 },
          ],
          completions: 2,
        },
        days,
        spendSeries: [latestPoint("EUR", 2), latestPoint("USD", 1.5)],
      })
    );
    const spend = byTestId("prompt-studio-dashboard-total-spend")!;
    expect(flat(spend).match(/€2\.00/g)?.length).toBe(1);
    expect(flat(spend)).toContain(formatPromptStudioMoney(2, "EUR", "en"));
    expect(flat(spend)).toContain(formatPromptStudioMoney(1.5, "USD", "en"));
    expect(flat(spend)).toBe(
      `${formatPromptStudioMoney(2, "EUR", "en")}, ${formatPromptStudioMoney(1.5, "USD", "en")}`
    );
    expect(flat(spend)).not.toContain("3.50");
    expect(byTestId("prompt-studio-dashboard-spend-chart-EUR")).not.toBeNull();
    expect(byTestId("prompt-studio-dashboard-spend-chart-USD")).not.toBeNull();
    const lineCharts = lines();
    expect(lineCharts).toHaveLength(3);
    expect((lineCharts[1].data() as any[])[29].cost).toBe(2);
    expect((lineCharts[2].data() as any[])[29].cost).toBe(1.5);
  });

  it("[finding 4] keeps the import result and notices visible after the import adds prompts", async () => {
    await mount(promptStudioDashboardView(), { hasPrompts: false });
    transport["importProject"].mockResolvedValue({
      prompts: 1,
      datasets: 1,
      items: 2,
      variables: 0,
      evaluators: 0,
      completions: 0,
      codeEvaluatorsOff: [],
      keptVariables: [],
      notices: [{ code: "outputsSkipped", count: 2 }],
    });
    const picked: { input: HTMLInputElement | null } = { input: null };
    vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (
      this: HTMLInputElement
    ) {
      if (this.type === "file") picked.input = this;
    });
    (
      byTestId("prompt-studio-dashboard-import")!.querySelector("button") as HTMLButtonElement
    ).click();
    await vi.waitFor(() => expect(picked.input).not.toBeNull(), 4000);
    const file = new File([JSON.stringify({ info: {}, data: {} })], "PROJECT.json", {
      type: "application/json",
    });
    Object.defineProperty(picked.input!, "files", { value: [file], configurable: true });
    picked.input!.dispatchEvent(new Event("change"));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId("prompt-studio-import-result")).not.toBeNull();
    }, 4000);
    expect(flat(byTestId("prompt-studio-import-notice"))).toBe(
      "2 outputs from the Forge export were not imported."
    );
    fixture.componentRef.setInput("hasPrompts", true);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId("prompt-studio-dashboard-totals")).not.toBeNull();
    }, 4000);
    expect(byTestId("prompt-studio-import-result")).not.toBeNull();
    expect(flat(byTestId("prompt-studio-import-counts"))).toContain("1 prompts");
    expect(flat(byTestId("prompt-studio-import-notice"))).toBe(
      "2 outputs from the Forge export were not imported."
    );
  });

  it("[C15] says how many completions have no known price when some have none", async () => {
    await mount(promptStudioDashboardView({ unpricedCount: 3 }));
    const note = byTestId("prompt-studio-dashboard-unpriced");
    expect(note).not.toBeNull();
    expect(flat(note)).toContain("3");
    expect(flat(note)).toContain("3 completions have no known price");
    (fixture.componentInstance as any).view.set(promptStudioDashboardView({ unpricedCount: 1 }));
    fixture.detectChanges();
    expect(flat(byTestId("prompt-studio-dashboard-unpriced"))).toContain(
      "1 completion has no known price"
    );
    expect(flat(byTestId("prompt-studio-dashboard-unpriced"))).not.toContain("1 completions");
    fixture.componentRef.setInput("revision", 1);
    (fixture.componentInstance as any).view.set(promptStudioDashboardView({ unpricedCount: 0 }));
    fixture.detectChanges();
    expect(byTestId("prompt-studio-dashboard-unpriced")).toBeNull();
  });
});
