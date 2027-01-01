/**
 * @module harness-prompt-studio/ui/components/editor/spec
 * @summary Editor area: the four tabs with the variable and evaluator counts, the Details tab,
 * and the cost range while text changes from the price the chosen model answers.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { formatPromptStudioEstimate } from "../../helpers/format";
import type { PromptStudioModelInfo, PromptStudioParams } from "../../../shared/contracts";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { fakePromptStudioTransport, promptStudioPrompt } from "../../testing/fake-transport";
import { DcfHarnessPromptStudioEditorComponent } from "./editor.component";
import { DcfHarnessPromptStudioModelBarComponent } from "../model-bar/model-bar.component";

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioEditorComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioEditorComponent>;

  beforeEach(() => {
    document.body.replaceChildren();
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioEditorComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioEditorComponent);
    fixture.componentRef.setInput(
      "prompt",
      promptStudioPrompt({ variables: { a: "1", b: "2" }, evaluatorCount: 3 })
    );
    fixture.componentRef.setInput("texts", {
      "sys-v1": "You are helpful.",
      "user-v1": "Hello {{name}}",
    });
    fixture.componentRef.setInput("evaluatorCount", 3);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  it("[C48] the Variables and Evaluators tabs show the count of variables and of evaluators", () => {
    const host = fixture.nativeElement as HTMLElement;
    const titles = [...host.querySelectorAll<HTMLElement>('[role="tab"]')].map((tab) =>
      (tab.textContent ?? "").trim()
    );
    expect(titles).toContain("Messages");
    expect(titles).toContain("Variables (2)");
    expect(titles).toContain("Evaluators (3)");
    expect(titles).toContain("Details");
  });

  it("switches between the tabs and keeps the Details tab of spec 1", () => {
    const host = fixture.nativeElement as HTMLElement;
    const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
    const detailsTab = tabs.find((tab) => (tab.textContent ?? "").trim().startsWith("Details"))!;
    detailsTab.click();
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-details"]')).not.toBeNull();
    const messagesTab = tabs.find((tab) => (tab.textContent ?? "").trim().startsWith("Messages"))!;
    messagesTab.click();
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-message-system"]')).not.toBeNull();
  });
});

const ALL_PARAMETERS = [
  "responseFormat",
  "seed",
  "frequencyPenalty",
  "presencePenalty",
  "maxTokens",
  "temperature",
  "topP",
  "stop",
];

function modelInfo(overrides: Partial<PromptStudioModelInfo> = {}): PromptStudioModelInfo {
  return {
    provider: "openai",
    model: "m-a",
    priceKnown: false,
    contextWindow: 128000,
    efforts: [],
    supportedParameters: ALL_PARAMETERS,
    protocol: "openai-completions",
    maxTemperature: 2,
    ...overrides,
  };
}

const MESSAGES = [
  { role: "system" as const, blocks: [] },
  {
    role: "user" as const,
    blocks: [
      { id: "b1", kind: "text" as const, muted: false, activeId: "v1", variants: [{ id: "v1" }] },
    ],
  },
];

async function mountModelBar(
  info: PromptStudioModelInfo,
  options: { texts?: Record<string, string>; params?: PromptStudioParams } = {}
): Promise<{ fixture: ComponentFixture<DcfHarnessPromptStudioModelBarComponent>; transport: ReturnType<typeof fakePromptStudioTransport> }> {
  const transport = fakePromptStudioTransport({ modelInfo: () => info });
  TestBed.configureTestingModule({
    imports: [DcfHarnessPromptStudioModelBarComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => [{ id: "openai", label: "OpenAI", models: ["m-a"] }] } },
      { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
    ],
  });
  translate();
  const fixture = TestBed.createComponent(DcfHarnessPromptStudioModelBarComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.componentRef.setInput("provider", "openai");
  fixture.componentRef.setInput("model", "m-a");
  fixture.componentRef.setInput("messages", MESSAGES);
  fixture.componentRef.setInput("texts", options.texts ?? { v1: "12345678" });
  fixture.componentRef.setInput("params", options.params ?? {});
  fixture.detectChanges();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(fixture.componentInstance.chatModels().length).toBeGreaterThan(0);
    expect(fixture.componentInstance["info"]()).not.toBeNull();
  }, 4000);
  fixture.detectChanges();
  return { fixture, transport };
}

describe("Cost range while text changes", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("[C50] updates the range from the chosen model's price: lower bound plus upper bound only with a token limit", async () => {
    const { fixture } = await mountModelBar(
      modelInfo({
        priceKnown: true,
        inputPerMillion: 10,
        outputPerMillion: 20,
        currency: "USD",
      })
    );
    const host = fixture.nativeElement as HTMLElement;
    const expectedMin = formatPromptStudioEstimate((2 * 10) / 1_000_000 + 20 / 1_000_000, "USD", "en");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-cost-estimate-range"]')?.textContent?.trim()).toBe(
        expectedMin
      );
    }, 4000);
    const first = host.querySelector('[data-testid="prompt-studio-cost-estimate-range"]')?.textContent?.trim();
    fixture.componentRef.setInput("texts", { v1: "12345678901234567890" });
    fixture.detectChanges();
    const expectedMinLong = formatPromptStudioEstimate((5 * 10) / 1_000_000 + 20 / 1_000_000, "USD", "en");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-cost-estimate-range"]')?.textContent?.trim()).toBe(
        expectedMinLong
      );
    }, 4000);
    expect(expectedMinLong).not.toBe(first);

    fixture.componentRef.setInput("params", { maxTokens: 100 });
    fixture.detectChanges();
    const expectedMax = formatPromptStudioEstimate((5 * 10) / 1_000_000 + (100 * 20) / 1_000_000, "USD", "en");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[data-testid="prompt-studio-cost-estimate-range"]')?.textContent).toBe(
        `${expectedMinLong} – ${expectedMax}`
      );
    }, 4000);
    fixture.destroy();
  });

  it("[C51] uses the price the model info answers and shows no range and never 0 when price is unknown", async () => {
    const priced = await mountModelBar(
      modelInfo({ priceKnown: true, inputPerMillion: 3, outputPerMillion: 15, currency: "EUR" })
    );
    const pricedHost = priced.fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      priced.fixture.detectChanges();
      expect(pricedHost.querySelector('[data-testid="prompt-studio-cost-estimate"]')).not.toBeNull();
    }, 4000);
    expect(priced.transport["modelInfo"]).toHaveBeenCalledWith("openai", "m-a");
    const pricedRange =
      pricedHost.querySelector('[data-testid="prompt-studio-cost-estimate-range"]')?.textContent ?? "";
    expect(pricedRange).toContain(
      formatPromptStudioEstimate((2 * 3) / 1_000_000 + 15 / 1_000_000, "EUR", "en")
    );
    expect(pricedRange).not.toBe(formatPromptStudioEstimate(0, "EUR", "en"));
    priced.fixture.destroy();
    document.body.replaceChildren();
    TestBed.resetTestingModule();

    const unknown = await mountModelBar(modelInfo({ priceKnown: false }));
    const unknownHost = unknown.fixture.nativeElement as HTMLElement;
    expect(unknownHost.querySelector('[data-testid="prompt-studio-cost-estimate"]')).toBeNull();
    expect(unknownHost.querySelector('[data-testid="prompt-studio-price-unknown"]')).not.toBeNull();
    expect(unknownHost.textContent).not.toBe(formatPromptStudioEstimate(0, "USD", "en"));
    unknown.fixture.destroy();
  });
});
