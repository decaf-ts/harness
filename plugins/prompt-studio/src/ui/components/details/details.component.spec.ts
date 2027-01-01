/**
 * @module harness-prompt-studio/ui/components/details/spec
 * @summary Details tab: created on, total completions, inference cost per currency and the
 * editable Description / Notes.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { beforeEach, describe, expect, it } from "vitest";
import pluginEn from "../../i18n/en.json";
import { promptStudioPrompt } from "../../testing/fake-transport";
import { formatPromptStudioMoney, promptStudioDate } from "../../helpers/format";
import { DcfHarnessPromptStudioDetailsComponent } from "./details.component";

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

describe("DcfHarnessPromptStudioDetailsComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioDetailsComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioDetailsComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioDetailsComponent);
  });

  it("shows Created on, Total completions, Inference cost per currency and the editable Description / Notes [C78]", () => {
    const prompt = promptStudioPrompt({
      createdAt: Date.UTC(2026, 0, 15, 12),
      notes: "Old notes",
    });
    fixture.componentRef.setInput("prompt", prompt);
    fixture.componentRef.setInput("totalCompletions", 12);
    fixture.componentRef.setInput("costs", [
      { currency: "USD", amount: 1.5 },
      { currency: "EUR", amount: 2 },
    ]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.textContent).toContain("Created on");
    expect(host.textContent).toContain("Total completions");
    expect(host.textContent).toContain("Inference cost");
    expect(host.textContent).toContain("Description / Notes");
    expect(host.querySelector('[data-testid="prompt-studio-details-created"]')?.textContent).toContain(
      promptStudioDate(prompt.createdAt, "en")
    );
    expect(host.querySelector('[data-testid="prompt-studio-details-total"]')?.textContent?.trim()).toBe(
      "12"
    );
    const cost = host.querySelector('[data-testid="prompt-studio-details-cost"]')!;
    const spans = [...cost.querySelectorAll("[data-currency]")];
    expect(spans.map((span) => span.getAttribute("data-currency"))).toEqual(["USD", "EUR"]);
    expect(spans[0].textContent).toContain(formatPromptStudioMoney(1.5, "USD", "en"));
    expect(spans[1].textContent).toContain(formatPromptStudioMoney(2, "EUR", "en"));

    const textarea = host.querySelector<HTMLTextAreaElement>(
      '[data-testid="prompt-studio-notes"] textarea'
    )!;
    expect(textarea.value).toBe("Old notes");
    textarea.value = "New notes";
    textarea.dispatchEvent(new Event("input"));
    fixture.detectChanges();
    let saved: { notes: string } | null = null;
    fixture.componentInstance.notesEvent.subscribe((event) => (saved = event));
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-notes-save"] button')!.click();
    expect(saved).toEqual({ notes: "New notes" });
  });

  it("shows no cost yet when no currency has an amount", () => {
    fixture.componentRef.setInput("prompt", promptStudioPrompt());
    fixture.componentRef.setInput("costs", []);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="prompt-studio-details-cost"]')?.textContent
    ).toContain("No cost yet");
  });

  it("shows a real non-zero cost without rounding it to zero", () => {
    fixture.componentRef.setInput("prompt", promptStudioPrompt());
    fixture.componentRef.setInput("costs", [{ currency: "USD", amount: 0.000045 }]);
    fixture.detectChanges();
    const cost = fixture.nativeElement.querySelector(
      '[data-testid="prompt-studio-details-cost"]'
    ) as HTMLElement;
    expect(cost.textContent).toContain(formatPromptStudioMoney(0.000045, "USD", "en"));
    expect(cost.textContent).toContain("0.000045");
    expect(cost.textContent).not.toMatch(/\$0\.00\b/);
  });

  it("says how many completions have no known price instead of No cost yet", () => {
    fixture.componentRef.setInput("prompt", promptStudioPrompt());
    fixture.componentRef.setInput("costs", []);
    fixture.componentRef.setInput("unpricedCount", 1);
    fixture.detectChanges();
    const cost = fixture.nativeElement.querySelector('[data-testid="prompt-studio-details-cost"]') as HTMLElement;
    expect(cost.textContent).toContain("1 completion has no known price");
    expect(cost.textContent).not.toContain("No cost yet");
  });

  it("notes the unpriced completions beside the known sums", () => {
    fixture.componentRef.setInput("prompt", promptStudioPrompt());
    fixture.componentRef.setInput("costs", [{ currency: "USD", amount: 1.5 }]);
    fixture.componentRef.setInput("unpricedCount", 23);
    fixture.detectChanges();
    const cost = fixture.nativeElement.querySelector('[data-testid="prompt-studio-details-cost"]') as HTMLElement;
    expect(cost.textContent).toContain(formatPromptStudioMoney(1.5, "USD", "en"));
    expect(cost.textContent).toContain("23 completions have no known price");
    expect(cost.textContent).not.toContain("No cost yet");
  });

  it("[C45] counts archived completions in Total completions and in Inference cost per currency", () => {
    fixture.componentRef.setInput("prompt", promptStudioPrompt({ notes: undefined }));
    fixture.componentRef.setInput("totalCompletions", 5);
    fixture.componentRef.setInput("costs", [{ currency: "USD", amount: 0.75 }]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="prompt-studio-details-total"]')?.textContent?.trim()).toBe(
      "5"
    );
    const cost = host.querySelector('[data-testid="prompt-studio-details-cost"]')!;
    expect(cost.querySelectorAll("[data-currency]")).toHaveLength(1);
    expect(cost.textContent).toContain(formatPromptStudioMoney(0.75, "USD", "en"));
  });
});
