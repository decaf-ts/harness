/**
 * @module harness-prompt-studio/ui/components/completion-card/spec
 * @summary Completion card: output, model, sent parameters, duration, tokens per second,
 * tokens in/out, cost and relative time.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { expectNoAxeViolations } from "@harness/testing/harness-ui-testing";
import { beforeEach, describe, expect, it } from "vitest";
import pluginEn from "../../i18n/en.json";
import {
  formatPromptStudioMoney,
  promptStudioAgo,
  promptStudioDuration,
  promptStudioTokensPerSecond,
} from "../../helpers/format";
import { promptStudioCompletion } from "../../testing/fake-transport";
import { DcfHarnessPromptStudioCompletionCardComponent } from "./completion-card.component";

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as {
    harness?: Record<string, unknown>;
  };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioCompletionCardComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioCompletionCardComponent>;
  const now = 1_700_000_200_000;
  const createdAt = 1_700_000_000_000;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioCompletionCardComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioCompletionCardComponent);
  });

  it("shows output, model, sent parameters, duration, tokens per second, tokens in/out, cost and relative time [C87]", async () => {
    fixture.componentRef.setInput("now", now);
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({
        createdAt,
        output: "The answer is 42.",
        provider: "openai",
        model: "gpt-4o",
        params: { temperature: 0.5, maxTokens: 100 },
        durationMs: 2000,
        usage: { inputTokens: 10, outputTokens: 20 },
        cost: 0.0012,
        currency: "USD",
        priceKnown: true,
      })
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const text = (id: string): string =>
      host.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? "";
    expect(text("prompt-studio-completion-output")).toBe("The answer is 42.");
    expect(text("prompt-studio-completion-model")).toContain("openai");
    expect(text("prompt-studio-completion-model")).toContain("gpt-4o");
    expect(text("prompt-studio-completion-params")).toContain("temperature=0.5");
    expect(text("prompt-studio-completion-params")).toContain("maxTokens=100");
    expect(text("prompt-studio-completion-duration")).toBe(promptStudioDuration(2000));
    expect(text("prompt-studio-completion-tps")).toBe(promptStudioTokensPerSecond(20, 2000));
    expect(text("prompt-studio-completion-tokens")).toBe("10 / 20");
    expect(text("prompt-studio-completion-cost")).toContain(
      formatPromptStudioMoney(0.0012, "USD", "en")
    );
    expect(text("prompt-studio-completion-ago")).toBe(promptStudioAgo(createdAt, now, "en"));
    expect(text("prompt-studio-completion-status")).toContain("Done");
    await expectNoAxeViolations(host);
  });

  it("offers Cancel on a queued or running completion, not on a finished one", () => {
    const cancelled: string[] = [];
    fixture.componentInstance.cancelEvent.subscribe((id) => cancelled.push(id));
    const host = fixture.nativeElement as HTMLElement;
    for (const status of ["queued", "running"] as const) {
      fixture.componentRef.setInput("completion", promptStudioCompletion({ id: "c1", status }));
      fixture.detectChanges();
      const button = host.querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-completion-cancel"] button'
      );
      expect(button).not.toBeNull();
      expect(button!.textContent).toContain("Cancel");
      if (status === "running") button!.click();
    }
    expect(cancelled).toEqual(["c1"]);
    fixture.componentRef.setInput("completion", promptStudioCompletion({ id: "c1", status: "done" }));
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-completion-cancel"]')).toBeNull();
  });

  it("shows the error and the unknown price of a failed completion", () => {
    fixture.componentRef.setInput("now", now);
    fixture.componentRef.setInput(
      "completion",
      promptStudioCompletion({
        status: "failed",
        output: undefined,
        error: "rate limited",
        priceKnown: false,
        cost: undefined,
        currency: undefined,
        durationMs: undefined,
        usage: undefined,
        params: {},
      })
    );
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="prompt-studio-completion-error"]')?.textContent).toContain(
      "rate limited"
    );
    expect(host.querySelector('[data-testid="prompt-studio-completion-cost"]')?.textContent).toContain(
      "Price unknown"
    );
    expect(host.querySelector('[data-testid="prompt-studio-completion-status"]')?.textContent).toContain(
      "Failed"
    );
    expect(host.querySelector('[data-testid="prompt-studio-completion-params"]')?.textContent).toContain(
      "None"
    );
  });
});
