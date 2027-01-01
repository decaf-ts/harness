/**
 * @module harness-prompt-studio/ui/components/rating/spec
 * @summary Rating control: four grades with name, label and tooltip, PATCH set and clear, and the
 * grade colour on the card edge in light and dark.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import type { PromptStudioRating } from "../../../shared/contracts";
import {
  fakePromptStudioTransport,
  promptStudioCompletion,
} from "../../testing/fake-transport";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { DcfHarnessPromptStudioCompletionCardComponent } from "../completion-card/completion-card.component";
import { DcfHarnessPromptStudioRatingComponent } from "./rating.component";
import { PROMPT_STUDIO_RATING_EDGES, PROMPT_STUDIO_RATING_GRADES } from "./theme";

const NAMES: Record<PromptStudioRating, string> = {
  great: "Great",
  good: "Good",
  neutral: "Neutral",
  bad: "Bad",
};

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

describe("DcfHarnessPromptStudioRatingComponent", () => {
  let fixture: ComponentFixture<DcfHarnessPromptStudioRatingComponent>;
  let transport: ReturnType<typeof fakePromptStudioTransport>;

  beforeEach(() => {
    document.body.replaceChildren();
    transport = fakePromptStudioTransport({
      completions: { p1: [promptStudioCompletion({ id: "c1", promptId: "p1" })] },
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessPromptStudioRatingComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessPromptStudioRatingComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.componentRef.setInput("completionId", "c1");
    fixture.detectChanges();
  });

  const button = (grade: PromptStudioRating): HTMLElement =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      `[data-testid="prompt-studio-rating-${grade}"]`
    )!;

  it("[C7] offers Great, Good, Neutral and Bad with the name in text, in the label and in the tooltip", () => {
    for (const grade of PROMPT_STUDIO_RATING_GRADES) {
      const element = button(grade);
      expect(element).not.toBeNull();
      expect(element.textContent).toContain(NAMES[grade]);
      const control = element.querySelector("button") ?? element;
      expect(control.getAttribute("aria-label")).toBe(`Rate: ${NAMES[grade]}`);
      element.dispatchEvent(new MouseEvent("mouseenter"));
      fixture.detectChanges();
      const tooltip = element.querySelector(".dcf-tooltip");
      expect(tooltip?.textContent).toContain(`Rate: ${NAMES[grade]}`);
      element.dispatchEvent(new MouseEvent("mouseleave"));
    }
  });

  it("[C7] pressing a grade sends PATCH with that grade and pressing it again sends null and clears the marker", async () => {
    button("good").click();
    await vi.waitFor(() =>
      expect(transport.patchCompletion).toHaveBeenCalledWith("c1", { rating: "good" })
    );
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(
        button("good").querySelector("button, [aria-pressed]")?.getAttribute("aria-pressed")
      ).toBe("true")
    );
    button("good").click();
    await vi.waitFor(() =>
      expect(transport.patchCompletion).toHaveBeenLastCalledWith("c1", { rating: null })
    );
    fixture.detectChanges();
    await vi.waitFor(() =>
      expect(
        button("good").querySelector("button, [aria-pressed]")?.getAttribute("aria-pressed")
      ).toBe("false")
    );
  });

  it("[C7] each grade marks the card edge with its colour token in light and dark", async () => {
    const card = TestBed.createComponent(DcfHarnessPromptStudioCompletionCardComponent);
    document.body.appendChild(card.nativeElement);
    for (const grade of PROMPT_STUDIO_RATING_GRADES) {
      const completion = promptStudioCompletion({
        id: `c-${grade}`,
        output: "done",
        rating: grade,
      });
      card.componentRef.setInput("completion", completion);
      card.detectChanges();
      const root = (card.nativeElement as HTMLElement).querySelector<HTMLElement>(
        `[data-testid="prompt-studio-completion-c-${grade}"]`
      )!;
      const light = PROMPT_STUDIO_RATING_EDGES[grade].split(" ").filter((token) => !token.startsWith("dark:"));
      const dark = PROMPT_STUDIO_RATING_EDGES[grade].split(" ").filter((token) => token.startsWith("dark:"));
      expect(light.length).toBeGreaterThan(0);
      expect(dark.length).toBeGreaterThan(0);
      for (const token of [...light, ...dark]) {
        expect(root.className, `${grade}: ${token}`).toContain(token);
      }
    }
    card.componentRef.setInput(
      "completion",
      promptStudioCompletion({ id: "c1", promptId: "p1", output: "done" })
    );
    card.detectChanges();
    const root = (card.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '[data-testid="prompt-studio-completion-c1"]'
    )!;
    const great = root.querySelector<HTMLElement>('[data-testid="prompt-studio-rating-great"]')!;
    great.click();
    await vi.waitFor(() => {
      card.detectChanges();
      expect(root.className).toContain("border-emerald-500");
    });
    great.click();
    await vi.waitFor(() => {
      card.detectChanges();
      expect(root.className).not.toContain("border-emerald-500");
      expect(root.getAttribute("data-rating")).toBe("none");
    });
    card.destroy();
  });
});
