/**
 * @module harness-prompt-studio/ui/components/cost-estimate/spec
 * @summary Cost estimate of Prompt Studio: range from the input estimate plus 1 output token to the
 * input estimate plus the token limit, nothing without a known price, lower bound only without a
 * token limit, and the breakdown with its numbers and notes.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import { provideRouter } from "@angular/router";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import pluginEn from "../../i18n/en.json";
import pluginPt from "../../i18n/pt.json";
import type { PromptStudioModelInfo } from "../../../shared/contracts";
import { formatPromptStudioEstimate } from "../../helpers/format";
import { DcfHarnessPromptStudioCostEstimateComponent } from "./cost-estimate.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

function info(overrides: Partial<PromptStudioModelInfo> = {}): PromptStudioModelInfo {
  return {
    provider: "openai",
    model: "m-a",
    priceKnown: true,
    inputPerMillion: 2,
    outputPerMillion: 8,
    currency: "USD",
    contextWindow: 128000,
    efforts: [],
    supportedParameters: [],
    ...overrides,
  };
}

function mount(options: {
  info?: PromptStudioModelInfo;
  text?: string;
  maxTokens?: number;
}): ComponentFixture<DcfHarnessPromptStudioCostEstimateComponent> {
  TestBed.configureTestingModule({
    imports: [DcfHarnessPromptStudioCostEstimateComponent],
    providers: [
      provideRouter([]),
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
    ],
  });
  translate();
  const fixture = TestBed.createComponent(DcfHarnessPromptStudioCostEstimateComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.componentRef.setInput("info", options.info ?? info());
  fixture.componentRef.setInput("text", options.text ?? "a".repeat(400));
  fixture.componentRef.setInput("maxTokens", options.maxTokens);
  fixture.detectChanges();
  return fixture;
}

const byTestId = (host: HTMLElement, id: string): HTMLElement | null =>
  host.querySelector(`[data-testid="${id}"]`);

beforeEach(() => document.body.replaceChildren());
afterEach(() => document.body.replaceChildren());

describe("DcfHarnessPromptStudioCostEstimateComponent", () => {
  it("shows the cost range from the input estimate plus 1 output token to the input estimate plus the token limit [C91]", () => {
    const fixture = mount({ maxTokens: 1000 });
    const host = fixture.nativeElement as HTMLElement;
    // 400 characters / 4 = 100 input tokens; input price 2, output price 8 per 1M.
    expect(fixture.componentInstance.inputTokens()).toBe(100);
    const min = formatPromptStudioEstimate((100 * 2 + 1 * 8) / 1_000_000, "USD", "en");
    const max = formatPromptStudioEstimate((100 * 2 + 1000 * 8) / 1_000_000, "USD", "en");
    const range = byTestId(host, "prompt-studio-cost-estimate-range");
    expect(range).not.toBeNull();
    expect(range!.textContent).toContain(min);
    expect(range!.textContent).toContain(max);
  });

  it("shows nothing with no known price and only the lower bound with no token limit [C92]", () => {
    const unknown = mount({ info: info({ priceKnown: false, inputPerMillion: undefined, outputPerMillion: undefined, currency: undefined }) });
    const unknownHost = unknown.nativeElement as HTMLElement;
    expect(byTestId(unknownHost, "prompt-studio-cost-estimate")).toBeNull();
    expect(unknownHost.textContent?.trim()).toBe("");

    TestBed.resetTestingModule();
    const bounded = mount({ maxTokens: undefined });
    const host = bounded.nativeElement as HTMLElement;
    const min = formatPromptStudioEstimate((100 * 2 + 1 * 8) / 1_000_000, "USD", "en");
    const range = byTestId(host, "prompt-studio-cost-estimate-range")!;
    expect(range.textContent).toContain(min);
    expect(range.textContent).not.toContain("–");
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-cost-estimate-trigger"] button')!.click();
    bounded.detectChanges();
    expect(byTestId(host, "prompt-studio-cost-estimate-max")).toBeNull();
  });

  it("shows a real tiny estimate with the same precision and never as zero", () => {
    const fixture = mount({
      info: info({ inputPerMillion: 0.1, outputPerMillion: 0.2, currency: "USD" }),
      text: "a".repeat(4),
      maxTokens: undefined,
    });
    const host = fixture.nativeElement as HTMLElement;
    const range = byTestId(host, "prompt-studio-cost-estimate-range")!.textContent ?? "";
    expect(range).toContain(formatPromptStudioEstimate((1 * 0.1 + 1 * 0.2) / 1_000_000, "USD", "en"));
    expect(range).toContain("0.0000003");
    expect(range).not.toMatch(/\$0\.00\b/);
  });

  it("writes the estimate with the same money formatter as the prices in Portuguese", () => {
    const fixture = mount({
      info: info({ inputPerMillion: 0.1, outputPerMillion: 0.2, currency: "USD" }),
      text: "a".repeat(4),
      maxTokens: undefined,
    });
    const service = TestBed.inject(TranslateService);
    const base = appEn as unknown as { harness?: Record<string, unknown> };
    service.setTranslation("pt", {
      ...(appEn as object),
      harness: { ...(base.harness ?? {}), ...pluginPt.harness },
    });
    service.use("pt");
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const range = byTestId(host, "prompt-studio-cost-estimate-range")!.textContent ?? "";
    expect(range).toContain(formatPromptStudioEstimate((1 * 0.1 + 1 * 0.2) / 1_000_000, "USD", "pt"));
    expect(range).toContain("US$");
    expect(range).not.toContain("$0.");
  });

  it("opens the breakdown with context cost, minimum and maximum totals and the notes [C93]", () => {
    const fixture = mount({ maxTokens: 1000 });
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-cost-estimate-trigger"] button')!.click();
    fixture.detectChanges();

    const context = byTestId(host, "prompt-studio-cost-estimate-context")!;
    expect(context.textContent).toContain("Context cost");
    expect(byTestId(host, "prompt-studio-cost-estimate-context-amount")!.textContent).toContain(
      formatPromptStudioEstimate((100 * 2) / 1_000_000, "USD", "en")
    );
    expect(byTestId(host, "prompt-studio-cost-estimate-context-detail")!.textContent).toContain("100");
    expect(byTestId(host, "prompt-studio-cost-estimate-context-detail")!.textContent).toContain("$2.00");

    const min = byTestId(host, "prompt-studio-cost-estimate-min")!;
    expect(min.textContent).toContain("Minimum total");
    expect(byTestId(host, "prompt-studio-cost-estimate-min-amount")!.textContent).toContain(
      formatPromptStudioEstimate((100 * 2 + 1 * 8) / 1_000_000, "USD", "en")
    );
    expect(min.textContent).toContain("1 output token");

    const max = byTestId(host, "prompt-studio-cost-estimate-max")!;
    expect(max.textContent).toContain("Maximum total");
    expect(byTestId(host, "prompt-studio-cost-estimate-max-amount")!.textContent).toContain(
      formatPromptStudioEstimate((100 * 2 + 1000 * 8) / 1_000_000, "USD", "en")
    );
    expect(max.textContent).toContain("1000");

    expect(byTestId(host, "prompt-studio-cost-estimate-note-tokens")!.textContent).toContain(
      "4 characters"
    );
    expect(byTestId(host, "prompt-studio-cost-estimate-note-prices")!.textContent.toLowerCase()).toContain(
      "may be out of date"
    );
  });
});
